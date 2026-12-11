package com.memora.assistant;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.regex.Pattern;

import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
class NoteIndex {
    record Note(long id, String title, String content, String ocrText, String description) {}
    record Hit(long id, String title, String excerpt, double similarity, List<String> evidenceLines) {
        Hit(long id, String title, String excerpt, double similarity) { this(id, title, excerpt, similarity, List.of()); }
        Hit(long id, String title, String excerpt) { this(id, title, excerpt, Double.NaN); }
    }

    private final JdbcClient db;
    private final TransactionTemplate transactions;
    private final EmbeddingModel embeddings;
    private final String model;
    private final PreparedAnswers prepared;
    private final tools.jackson.databind.ObjectMapper json;

    NoteIndex(JdbcClient db, TransactionTemplate transactions, EmbeddingModel embeddings,
              PreparedAnswers prepared, tools.jackson.databind.ObjectMapper json,
              @Value("${spring.ai.ollama.embedding.model:qwen3-embedding:0.6b}") String model) {
        this.prepared = prepared;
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
                prepared.wake();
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
        var notes = db.sql("SELECT id, title, content, ocr_text, photo_description " + PENDING + " ORDER BY id LIMIT 3")
                .param("owner", owner).param("model", model)
                .query((rs, n) -> new Note(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5))).list();
        for (var note : notes) {
            var parts = new ArrayList<>(split(note.content()));
            parts.addAll(split(note.ocrText()));
            parts.addAll(split(note.description()));
            if (parts.isEmpty()) parts.add(note.title());
            var vectors = embeddings.embed(parts.stream().map(p -> note.title() + "\n" + p).toList());
            if (vectors.size() != parts.size()) throw new IllegalStateException("Incomplete embedding batch");
            // Generate outside the lock. Publish only if this exact note still exists.
            transactions.executeWithoutResult(tx -> {
                var unchanged = db.sql("SELECT id FROM memories WHERE id=? AND owner_name=? AND title=? AND content=? AND ocr_text=? AND photo_description=? FOR UPDATE")
                        .params(note.id(), owner, note.title(), note.content(), note.ocrText(), note.description()).query(Long.class).optional();
                if (unchanged.isEmpty()) return;
                db.sql("DELETE FROM note_chunks WHERE memory_id=?").param(note.id()).update();
                for (int i = 0; i < parts.size(); i++) {
                    db.sql("INSERT INTO note_chunks (memory_id, ordinal, model, excerpt, embedding) VALUES (?,?,?,?,CAST(? AS vector))")
                            .params(note.id(), i, model, parts.get(i), vector(vectors.get(i))).update();
                }
            });
        }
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

    List<Hit> literalNotes(String owner, String pattern) {
        Pattern term = Pattern.compile(pattern, Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
        return db.sql("""
                SELECT id,title,CASE
                    WHEN regexp_like(content,:pattern,'i') THEN content
                    WHEN regexp_like(ocr_text,:pattern,'i') THEN ocr_text
                    WHEN regexp_like(photo_description,:pattern,'i') THEN photo_description
                    WHEN regexp_like(alternate_description,:pattern,'i') THEN alternate_description
                    ELSE coalesce(nullif(content,''),nullif(ocr_text,''),nullif(photo_description,''),title)
                END AS excerpt FROM memories
                WHERE owner_name=:owner AND (regexp_like(title,:pattern,'i') OR regexp_like(content,:pattern,'i')
                    OR regexp_like(ocr_text,:pattern,'i') OR regexp_like(photo_description,:pattern,'i')
                    OR regexp_like(alternate_title,:pattern,'i') OR regexp_like(alternate_description,:pattern,'i'))
                ORDER BY id DESC LIMIT 20
                """).param("owner",owner).param("pattern", pattern)
                .query((rs,n) -> {
                    String excerpt = rs.getString(3);
                    var match = term.matcher(excerpt);
                    int start = match.find() ? Math.max(0, match.start() - 60) : 0;
                    if (start > 0 && Character.isLowSurrogate(excerpt.charAt(start))) start--;
                    int end = Math.min(excerpt.length(), start + 240);
                    if (end < excerpt.length() && Character.isLowSurrogate(excerpt.charAt(end))) end--;
                    return new Hit(rs.getLong(1), rs.getString(2), excerpt.substring(start, end));
                }).list();
    }

    // Small notebooks fit directly in the prompt. Avoid loading the embedding model
    // or building vectors for unrelated notes before answering the first question.
    List<Hit> compactContext(String owner, boolean photosOnly) {
        var notes = db.sql("""
                SELECT id,title,left(content,1601),left(ocr_text,1601),left(photo_description,1601)
                FROM memories WHERE owner_name=? AND (NOT ? OR image_type IS NOT NULL) ORDER BY id DESC LIMIT 6
                """).params(owner, photosOnly)
                .query((r,n) -> new Note(r.getLong(1),r.getString(2),r.getString(3),r.getString(4),r.getString(5))).list();
        if (notes.size() > 5) return List.of();
        var hits = new ArrayList<Hit>();
        int length = 0;
        for (var note : notes) {
            var fields = List.of(note.content(),note.ocrText(),note.description()).stream().filter(t -> !t.isBlank()).toList();
            for (String field : fields.isEmpty() ? List.of(note.title()) : fields) {
                length += field.length() + note.title().length();
                if (length > 1600 || hits.size() >= 8) return List.of();
                hits.add(new Hit(note.id(), note.title(), field));
            }
        }
        return hits;
    }

    List<Hit> matchingPhotos(String owner, String subject) {
        // The lookup grammar accepts only letters, numbers, spaces and hyphens.
        String pattern = subject.matches("[a-z0-9 -]+") ? "(^|[^a-z0-9])" + subject + "([^a-z0-9]|$)" : subject;
        return db.sql("""
                SELECT id,title,
                    CASE WHEN regexp_like(lower(photo_description), :pattern) OR regexp_like(lower(alternate_description), :pattern) THEN photo_description
                         WHEN regexp_like(lower(title), :pattern) OR regexp_like(lower(alternate_title), :pattern) THEN title
                         WHEN regexp_like(lower(content), :pattern) THEN content ELSE ocr_text END AS excerpt
                FROM memories WHERE owner_name=:owner AND image_type IS NOT NULL AND (
                    regexp_like(lower(title), :pattern) OR regexp_like(lower(photo_description), :pattern)
                    OR regexp_like(lower(alternate_title), :pattern) OR regexp_like(lower(alternate_description), :pattern)
                    OR regexp_like(lower(content), :pattern) OR regexp_like(lower(ocr_text), :pattern))
                ORDER BY id DESC LIMIT 20
                """).param("owner", owner).param("pattern", pattern)
                .query((rs, n) -> new Hit(rs.getLong(1), rs.getString(2), rs.getString(3))).list();
    }

    String photoReadiness(String owner) {
        return db.sql("""
                SELECT CASE WHEN count(*) = 0 THEN 'insufficient'
                    WHEN count(*) = sum(CASE WHEN analysis_status='pending' THEN 1 ELSE 0 END) THEN 'photoPending'
                    ELSE 'searchable' END FROM memories WHERE owner_name=? AND image_type IS NOT NULL
                """).param(owner).query(String.class).single();
    }

    List<Hit> retrieve(String owner, String question) {
        return retrieve(owner, question, false);
    }

    List<Hit> retrieve(String owner, String question, boolean photosOnly) {
        if (!db.sql("SELECT EXISTS (SELECT 1 FROM memories WHERE owner_name=?)")
                .param(owner).query(Boolean.class).single()) return List.of();
        String query = vector(embeddings.embed("Instruct: Given a question, retrieve personal notes that answer it.\nQuery: " + question));
        List<String> terms = keywordTerms(question);
        var han = terms.stream().filter(s -> Character.UnicodeScript.of(s.codePointAt(0)) == Character.UnicodeScript.HAN).toList();
        return db.sql("""
                WITH scores AS (
                    SELECT m.id, m.title, c.ordinal, c.excerpt, c.answer_lines,
                      1 - (c.embedding <=> CAST(:vector AS vector)) AS semantic,
                      ts_rank_cd(to_tsvector('english', m.title || ' ' || c.excerpt),
                                 websearch_to_tsquery('english', :words)) AS lexical,
                      (SELECT count(*) FROM regexp_split_to_table(:grams, ' ') g
                       WHERE g <> '' AND strpos(m.title || ' ' || c.excerpt, g) > 0) AS overlap,
                      strpos(lower(m.title || ' ' || c.excerpt), lower(:question)) > 0 AS exact
                    FROM memories m JOIN note_chunks c ON c.memory_id=m.id
                    WHERE m.owner_name=:owner AND c.model=:model AND (NOT :photosOnly OR m.image_type IS NOT NULL)
                ), ranked AS (
                    SELECT *, semantic + least(lexical, 0.22) + least(overlap * 0.04, 0.2) + CASE WHEN exact THEN 0.25 ELSE 0 END AS score
                    FROM scores WHERE semantic >= 0.45 OR lexical > 0 OR overlap > 0 OR exact
                ), best AS (
                    SELECT DISTINCT ON (id) * FROM ranked ORDER BY id, score DESC, ordinal
                )
                SELECT id,title,excerpt,semantic,answer_lines FROM best ORDER BY score DESC,id LIMIT 5
                """).param("photosOnly", photosOnly).param("words", String.join(" OR ", terms)).param("grams", String.join(" ", han))
                .param("vector", query).param("question", question).param("owner", owner).param("model", model)
                .query((rs, n) -> new Hit(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getDouble(4),
                        rs.getString(5) == null ? List.of() : List.of(json.readValue(rs.getString(5), String[].class)))).list();
    }

    boolean stillCurrent(String owner, Hit hit) {
        return db.sql("""
                SELECT EXISTS(SELECT 1 FROM memories WHERE owner_name=? AND id=? AND title=?
                       AND (strpos(content, ?) > 0 OR strpos(ocr_text, ?) > 0 OR strpos(photo_description, ?) > 0 OR (content='' AND ocr_text='' AND photo_description='' AND title=?)))
                """).params(owner, hit.id(), hit.title(), hit.excerpt(), hit.excerpt(), hit.excerpt(), hit.excerpt()).query(Boolean.class).single();
    }
}
