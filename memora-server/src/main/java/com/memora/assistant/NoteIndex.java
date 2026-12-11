package com.memora.assistant;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.concurrent.locks.ReentrantLock;
import java.util.regex.Pattern;

import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
class NoteIndex {
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(NoteIndex.class);

    // Quantized CPU kernels can round a borderline match to either side of a cutoff.
    // The margin widens candidate review only; the source still has to answer the question.
    private static final double RECALL_MARGIN = 0.01;
    record Note(long id, String title, String content, String ocrText, String description, boolean image) {}
    record Hit(long id, String title, String excerpt, double similarity, List<String> evidenceLines, boolean hasImage, boolean hinted) {
        Hit(long id, String title, String excerpt, double similarity, List<String> evidenceLines, boolean hasImage) {
            this(id, title, excerpt, similarity, evidenceLines, hasImage, false);
        }
        boolean worthReview() { return hinted || similarity >= 0.45 - RECALL_MARGIN; }
        Hit(long id, String title, String excerpt, double similarity, List<String> evidenceLines) {
            this(id, title, excerpt, similarity, evidenceLines, false);
        }
        String mediaType() { return hasImage ? "Note with attached image" : "Text only"; }
        Hit(long id, String title, String excerpt, double similarity) { this(id, title, excerpt, similarity, List.of()); }
        Hit(long id, String title, String excerpt) { this(id, title, excerpt, Double.NaN); }
    }

    private final JdbcClient db;
    private final TransactionTemplate transactions;
    private final EmbeddingModel embeddings;
    private final ReentrantLock embeddingSlot = new ReentrantLock(true);
    private final ShortNoteReader shortReader;
    private final String model;
    private final tools.jackson.databind.ObjectMapper json;

    NoteIndex(JdbcClient db, TransactionTemplate transactions, EmbeddingModel embeddings, ShortNoteReader shortReader,
              tools.jackson.databind.ObjectMapper json,
              @Value("${spring.ai.ollama.embedding.model:qwen3-embedding:0.6b}") String model) {
        this.shortReader = shortReader;
        this.json = json;
        this.db = db;
        this.transactions = transactions;
        this.embeddings = embeddings;
        this.model = model;
    }

    private static final String PENDING = """
            FROM memories m WHERE m.owner_name = :owner AND NOT EXISTS
            (SELECT 1 FROM note_chunks c WHERE c.memory_id = m.id AND c.model = :model AND c.ordinal = 0)
            """;

    @org.springframework.transaction.event.TransactionalEventListener
    void saved(com.memora.memory.MemoryService.Saved event) {
        if (backgroundIndex) queueBatch(event.owner());
    }

    @org.springframework.scheduling.annotation.Scheduled(initialDelay=4000, fixedDelay=5000)
    void prepareNotebooks() {
        if (!backgroundIndex) return;
        // Prepare even the first note so conversational search can rank it at query time.
        var owner = db.sql("""
                SELECT m.owner_name FROM memories m
                WHERE NOT EXISTS (SELECT 1 FROM note_chunks c WHERE c.memory_id=m.id AND c.model=? AND c.ordinal=0)
                ORDER BY m.id LIMIT 1
                """).param(model).query(String.class).optional();
        var failure = lastFailure;
        if (failure == null || System.nanoTime() >= failure.retryAfter()) owner.ifPresent(this::queueBatch);
    }

    @Value("${memora.search.background-index:true}")
    private boolean backgroundIndex;

    private final java.util.concurrent.atomic.AtomicBoolean indexing = new java.util.concurrent.atomic.AtomicBoolean();
    private record IndexFailure(String owner, long retryAfter) {}
    private volatile IndexFailure lastFailure;

    boolean readyForSearch(String owner) {
        if (!db.sql("SELECT EXISTS (SELECT 1 " + PENDING + ")").param("owner", owner)
                .param("model", model).query(Boolean.class).single()) return true;
        var failure = lastFailure;
        if (failure != null && failure.owner().equals(owner) && System.nanoTime() < failure.retryAfter()) {
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE, "Local indexing unavailable");
        }
        queueBatch(owner);
        return false;
    }

    private void queueBatch(String owner) {
        if (!indexing.compareAndSet(false, true)) return;
        Thread.startVirtualThread(() -> {
            try {
                indexBatch(owner);
                lastFailure = null;
            } catch (RuntimeException e) {
                lastFailure = new IndexFailure(owner, System.nanoTime() + java.time.Duration.ofSeconds(15).toNanos());
                org.slf4j.LoggerFactory.getLogger(NoteIndex.class).warn("Local indexing failed ({})", e.getClass().getSimpleName());
            } finally {
                indexing.set(false);
            }
        });
    }

    private void indexBatch(String owner) {
        var notes = db.sql("SELECT id, title, content, ocr_text, photo_description, image_type IS NOT NULL " + PENDING + " ORDER BY id LIMIT 3")
                .param("owner", owner).param("model", model)
                .query((rs, n) -> new Note(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5), rs.getBoolean(6))).list();
        for (var note : notes) {
            var parts = new ArrayList<>(split(note.content()));
            parts.addAll(split(note.ocrText()));
            parts.addAll(split(note.description()));
            if (parts.isEmpty()) parts.add(note.title());
            var vectors = embedPassages(parts.stream().map(p -> note.title() + "\n" + p).toList());
            // Generate outside the lock. Publish only if this exact note still exists.
            transactions.executeWithoutResult(tx -> {
                var unchanged = db.sql("SELECT id FROM memories WHERE id=? AND owner_name=? AND title=? AND content=? AND ocr_text=? AND photo_description=? FOR UPDATE")
                        .params(note.id(), owner, note.title(), note.content(), note.ocrText(), note.description()).query(Long.class).optional();
                if (unchanged.isEmpty()) return;
                db.sql("DELETE FROM note_chunks WHERE memory_id=?").param(note.id()).update();
                for (int i = 0; i < parts.size(); i++) {
                    String excerpt = parts.get(i);
                    String lines = json.writeValueAsString(PreparedAnswers.evidenceLines(note.title(), excerpt));
                    db.sql("INSERT INTO note_chunks (memory_id, ordinal, model, excerpt, embedding, answer_lines) VALUES (?,?,?,?,CAST(? AS vector),?)")
                            .params(note.id(), i, model, excerpt, vector(vectors.get(i)), lines).update();
                }
            });
            if (!note.image()) shortReader.prepare(owner, note.id(), note.title(), note.content());
        }
    }

    private List<float[]> embedPassages(List<String> passages) {
        var vectors = new ArrayList<float[]>(passages.size());
        // Give a waiting lookup a turn between small background requests.
        for (int start = 0; start < passages.size(); start += 2) {
            shortReader.awaitBackgroundTurn();
            var batch = passages.subList(start, Math.min(start + 2, passages.size()));
            embeddingSlot.lock();
            try {
                var result = embeddings.embed(batch);
                if (result.size() != batch.size()) throw new IllegalStateException("Incomplete embedding batch");
                vectors.addAll(result);
            } finally {
                embeddingSlot.unlock();
            }
        }
        return vectors;
    }

    private String embedQuestion(Query query) {
        long start = System.nanoTime();
        embeddingSlot.lock();
        long acquired = System.nanoTime();
        float[] values;
        try {
            values = embeddings.embed("Instruct: Given a question, retrieve personal notes that answer it.\nQuery: " + query.text());
        } finally {
            embeddingSlot.unlock();
        }
        long received = System.nanoTime();
        String encoded = vector(values);
        log.debug("Uncached query vector: localQueue={}ms, modelRequest={}ms, encoding={}ms",
                (acquired - start) / 1_000_000, (received - acquired) / 1_000_000, (System.nanoTime() - received) / 1_000_000);
        return encoded;
    }

    static List<String> split(String text) {
        int[] chars = text.codePoints().toArray();
        var chunks = new ArrayList<String>();
        for (int start = 0; start < chars.length; start += 800) {
            int count = Math.min(900, chars.length - start);
            chunks.add(new String(chars, start, count));
            if (start + count == chars.length) break;
        }
        return chunks;
    }

    private String vector(float[] values) {
        if (values.length != 1024) throw new IllegalStateException("Expected a 1024-dimensional embedding");
        for (float value : values) if (!Float.isFinite(value)) throw new IllegalStateException("Non-finite embedding");
        return Arrays.toString(values);
    }

    private static final Pattern WORDS = Pattern.compile("[\\p{IsLatin}\\p{N}]+|\\p{IsHan}+");

    static List<String> keywordTerms(String question) {
        var terms = new LinkedHashSet<String>();
        var matcher = WORDS.matcher(question.toLowerCase(Locale.ROOT));
        while (matcher.find() && terms.size() < 24) {
            String word = matcher.group();
            if (Character.UnicodeScript.of(word.codePointAt(0)) == Character.UnicodeScript.HAN) {
                int[] chars = word.codePoints().toArray();
                for (int i = 0; i + 1 < chars.length && terms.size() < 24; i++) {
                    terms.add(new String(chars, i, 2));
                }
            } else {
                terms.add(word);
            }
        }
        return List.copyOf(terms);
    }

    String photoReadiness(String owner) {
        return db.sql("""
                SELECT CASE WHEN count(*) = 0 THEN 'insufficient'
                    WHEN count(*) = sum(CASE WHEN analysis_status='pending' THEN 1 ELSE 0 END) THEN 'photoPending'
                    ELSE 'searchable' END FROM memories WHERE owner_name=? AND image_type IS NOT NULL
                """).param(owner).query(String.class).single();
    }

    private record Query(String owner, String text) {}
    // This service uses one embedding model for its lifetime. Only question vectors are reusable across note edits.
    private final java.util.Map<Query, String> questionVectors = java.util.Collections.synchronizedMap(
            new java.util.LinkedHashMap<>(32, .75f, true) {
                @Override protected boolean removeEldestEntry(java.util.Map.Entry<Query, String> eldest) {
                    return size() > 128;
                }
            });

    List<Hit> retrieve(String owner, String question) {
        if (!db.sql("SELECT EXISTS (SELECT 1 FROM memories WHERE owner_name=?)")
                .param(owner).query(Boolean.class).single()) return List.of();
        long start = System.nanoTime();
        String query = questionVectors.computeIfAbsent(new Query(owner, question), this::embedQuestion);
        long vectorReady = System.nanoTime();
        List<String> terms = keywordTerms(question);
        var han = terms.stream().filter(s -> Character.UnicodeScript.of(s.codePointAt(0)) == Character.UnicodeScript.HAN).toList();
        // Hints may add overlooked candidates. They never filter the whole-question search.
        var pattern = PhotoLookup.subject(question).map(KeywordLookup::literal)
                .or(() -> NameRecall.parse(question).map(NameRecall::categoryPattern))
                .orElseGet(() -> KeywordLookup.pattern(question));
        var hits = db.sql("""
                WITH scores AS (
                    SELECT m.id, m.title, c.ordinal, c.excerpt, c.answer_lines, m.image_type IS NOT NULL AS has_image,
                      CASE WHEN :hint = '' THEN false ELSE regexp_like(concat_ws(' ', m.title, c.excerpt, m.alternate_title, m.alternate_description), :hint, 'i') END AS hinted,
                      1 - (c.embedding <=> CAST(:vector AS vector)) AS semantic,
                      ts_rank_cd(to_tsvector('english', m.title || ' ' || c.excerpt),
                                 websearch_to_tsquery('english', :words)) AS lexical,
                      (SELECT count(*) FROM regexp_split_to_table(:grams, ' ') g
                       WHERE g <> '' AND strpos(m.title || ' ' || c.excerpt, g) > 0) AS overlap,
                      strpos(lower(m.title || ' ' || c.excerpt), lower(:question)) > 0 AS exact
                    FROM memories m JOIN note_chunks c ON c.memory_id=m.id
                    WHERE m.owner_name=:owner AND c.model=:model
                ), ranked AS (
                    SELECT *, semantic + least(lexical, 0.22) + least(overlap * 0.04, 0.2) + CASE WHEN exact THEN 0.25 ELSE 0 END AS score
                    FROM scores
                ), best AS (
                    SELECT DISTINCT ON (id) * FROM ranked
                    WHERE semantic >= 0.45 - :margin OR lexical > 0 OR overlap > 0 OR exact
                    ORDER BY id, score DESC, ordinal
                ), anchors AS (
                    SELECT * FROM best ORDER BY score DESC,id LIMIT 5
                ), other_script AS (
                    SELECT r.id, r.ordinal, r.semantic, max(r.semantic) OVER () AS peak
                    FROM ranked r CROSS JOIN anchors a
                    WHERE (SELECT count(*) FROM anchors) = 1 AND a.semantic >= 0.50 - :margin
                      AND (r.excerpt ~ '[㐀-鿿]') <> (a.excerpt ~ '[㐀-鿿]')
                ), possible_extra AS (
                    SELECT DISTINCT ON (id) * FROM ranked
                    WHERE id NOT IN (SELECT id FROM best)
                      AND (hinted OR (semantic >= 0.30 - :margin AND EXISTS (SELECT 1 FROM anchors WHERE semantic >= 0.50 - :margin)
                           AND semantic >= (SELECT max(semantic) FROM anchors) - 0.27 - :margin)
                           OR (id,ordinal) IN (SELECT id,ordinal FROM other_script
                               WHERE semantic >= 0.25 AND semantic >= 0.9 * peak))
                    ORDER BY id, hinted DESC, score DESC, ordinal
                ), extra AS (
                    SELECT s.* FROM possible_extra s
                    WHERE s.hinted OR ((SELECT count(*) FROM anchors)=1
                        AND (s.excerpt ~ '[㐀-鿿]') <> (SELECT p.excerpt ~ '[㐀-鿿]' FROM anchors p LIMIT 1))
                    OR EXISTS (
                        SELECT 1 FROM anchors p
                        JOIN note_chunks pc ON pc.memory_id=p.id AND pc.ordinal=p.ordinal AND pc.model=:model
                        JOIN note_chunks sc ON sc.memory_id=s.id AND sc.ordinal=s.ordinal AND sc.model=:model
                        WHERE p.semantic >= 0.45 - :margin AND (sc.embedding <=> pc.embedding) <= 0.55 + :margin)
                ), candidates AS (
                    SELECT *, false AS supplementary FROM best
                    UNION ALL SELECT *, true FROM extra
                )
                SELECT id,title,excerpt,semantic,answer_lines,has_image,hinted OR supplementary FROM candidates ORDER BY score DESC,id
                """).param("margin", RECALL_MARGIN).param("hint", pattern == null ? "" : pattern).param("words", String.join(" OR ", terms)).param("grams", String.join(" ", han))
                .param("vector", query).param("question", question).param("owner", owner).param("model", model)
                .query((rs, n) -> new Hit(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getDouble(4),
                        rs.getString(5) == null ? List.of() : List.of(json.readValue(rs.getString(5), String[].class)), rs.getBoolean(6), rs.getBoolean(7))).list();
        log.debug("Recall retrieval: embedding={}ms, ranking={}ms, candidates={}",
                (vectorReady - start) / 1_000_000, (System.nanoTime() - vectorReady) / 1_000_000, hits.size());
        return hits;
    }

    long lastNoteId(String owner) {
        return db.sql("SELECT coalesce(max(id),0) FROM memories WHERE owner_name=?")
                .param(owner).query(Long.class).single();
    }

    record Passage(int ordinal, Hit hit) {}

    List<Passage> scanPage(String owner, long lastId, long afterId, int afterOrdinal) {
        return db.sql("""
                SELECT m.id,c.ordinal,m.title,c.excerpt,c.answer_lines,m.image_type IS NOT NULL
                FROM memories m JOIN note_chunks c ON c.memory_id=m.id
                WHERE m.owner_name=? AND c.model=? AND m.id<=? AND (m.id,c.ordinal)>(?,?)
                ORDER BY m.id,c.ordinal LIMIT 16
                """).params(owner, model, lastId, afterId, afterOrdinal).query((rs,n) ->
                new Passage(rs.getInt(2), new Hit(rs.getLong(1), rs.getString(3), rs.getString(4), 0,
                        rs.getString(5) == null ? List.of() : List.of(json.readValue(rs.getString(5), String[].class)),
                        rs.getBoolean(6), true))).list();
    }

    boolean stillCurrent(String owner, Hit hit) {
        return db.sql("""
                SELECT EXISTS(SELECT 1 FROM memories WHERE owner_name=? AND id=? AND title=?
                       AND (strpos(content, ?) > 0 OR strpos(ocr_text, ?) > 0 OR strpos(photo_description, ?) > 0 OR title=?))
                """).params(owner, hit.id(), hit.title(), hit.excerpt(), hit.excerpt(), hit.excerpt(), hit.excerpt()).query(Boolean.class).single();
    }
}
