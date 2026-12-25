package com.memora.assistant;

import com.memora.ops.LocalTracing.Call;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Predicate;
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
    record Note(long id, String title, String content, String ocrText, String description, boolean image, long revision) {}
    record Origin(long attachmentId, String kind, int ordinal, int position, String name) {}
    private record Part(String text, Long attachmentId, Integer ordinal) {}
    private static Origin origin(java.sql.ResultSet rs) throws java.sql.SQLException {
        long key = rs.getLong("attachment_id");
        if (rs.wasNull()) return null;
        return new Origin(key,rs.getString("kind"),rs.getInt("segment_ordinal"),
                rs.getInt("source_position"),rs.getString("attachment_name"));
    }

    record Hit(long id, String title, String excerpt, double similarity, List<String> evidenceLines, boolean hasImage,
               boolean supplementary, Origin origin) {
        Hit(long id, String title, String excerpt, double similarity, List<String> evidenceLines,
            boolean hasImage, boolean supplementary) {
            this(id,title,excerpt,similarity,evidenceLines,hasImage,supplementary,null);
        }
        NotebookAssistant.Citation cite(String quote) {
            return new NotebookAssistant.Citation(id, title, quote, origin);
        }
        Hit(long id, String title, String excerpt, double similarity, List<String> evidenceLines, boolean hasImage) {
            this(id, title, excerpt, similarity, evidenceLines, hasImage, false);
        }
        boolean worthReview() { return supplementary || similarity >= 0.45 - RECALL_MARGIN; }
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
    private final RedisVectorCache cache;
    private final tools.jackson.databind.ObjectMapper json;

    NoteIndex(JdbcClient db, TransactionTemplate transactions, EmbeddingModel embeddings, ShortNoteReader shortReader,
              tools.jackson.databind.ObjectMapper json, RedisVectorCache cache,
              @Value("${spring.ai.ollama.embedding.model:qwen3-embedding:0.6b}") String model) {
        this.cache = cache;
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
        if (backgroundIndex) batches.request(event.owner(), false);
    }

    @org.springframework.scheduling.annotation.Scheduled(initialDelay=4000, fixedDelay=5000)
    void prepareNotebooks() {
        if (!backgroundIndex) return;
        // Recovery for a restart or a change made outside the save path.
        db.sql("""
                SELECT m.owner_name FROM memories m
                WHERE NOT EXISTS (SELECT 1 FROM note_chunks c WHERE c.memory_id=m.id AND c.model=? AND c.ordinal=0)
                GROUP BY m.owner_name ORDER BY min(m.id) LIMIT 16
                """).param(model).query(String.class).list().forEach(owner -> batches.request(owner, false));
    }

    @Value("${memora.search.background-index:true}")
    private boolean backgroundIndex;

    private static final int BATCH_SIZE = 3;
    private final IndexBatches batches = new IndexBatches(this::indexBatch,
            Executors.newSingleThreadScheduledExecutor(Thread.ofVirtual().name("memora-index").factory()));

    @jakarta.annotation.PreDestroy
    void stopIndexing() {
        batches.stop();
    }

    boolean readyForSearch(String owner) {
        int pending = pendingSample(owner);
        if (pending == 0) return true;
        if (!batches.request(owner, true)) {
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE, "Local indexing unavailable");
        }
        // Report bulk work immediately. A single batch can finish within the current request.
        if (pending > BATCH_SIZE) return false;
        long start = System.nanoTime();
        batches.awaitIdle(owner, TimeUnit.SECONDS.toMillis(5));
        // A wakeup cannot prove that every revision was indexed. Recheck the durable queue.
        boolean ready = !Thread.currentThread().isInterrupted() && pendingSample(owner) == 0;
        log.debug("Index wait pending={} elapsedMs={} ready={}", pending,
                TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start), ready);
        return ready;
    }

    private int pendingSample(String owner) {
        // One extra row distinguishes a single batch from a backlog without counting the entire import.
        return db.sql("SELECT count(*) FROM (SELECT 1 " + PENDING + " LIMIT :cap) AS backlog")
                .param("owner", owner).param("model", model).param("cap", BATCH_SIZE + 1)
                .query(Integer.class).single();
    }

    // The database holds the durable backlog. Keep one wakeup per owner, even when a save
    // commits after the running batch took its snapshot. Each task handles at most three notes.
    static final class IndexBatches {
        private final Predicate<String> process;
        private final ScheduledExecutorService worker;
        private final LinkedHashSet<String> pending = new LinkedHashSet<>();
        private final java.util.Set<String> cooling = new java.util.HashSet<>();
        private boolean running;
        private String activeOwner;

        IndexBatches(Predicate<String> process, ScheduledExecutorService worker) {
            this.process = process;
            this.worker = worker;
        }

        synchronized boolean request(String owner, boolean foreground) {
            if (worker.isShutdown() || cooling.contains(owner)) return false;
            if (foreground) pending.addFirst(owner);
            else pending.add(owner);
            dispatch();
            return true;
        }

        synchronized void awaitIdle(String owner, long timeoutMillis) {
            long deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(timeoutMillis);
            while (!worker.isShutdown() && (pending.contains(owner) || owner.equals(activeOwner))) {
                long remaining = deadline - System.nanoTime();
                if (remaining <= 0) return;
                try {
                    TimeUnit.NANOSECONDS.timedWait(this, remaining);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    return;
                }
            }
        }

        private void dispatch() {
            if (!running && !pending.isEmpty() && !worker.isShutdown()) {
                running = true;
                worker.execute(this::runOne);
            }
        }

        private void runOne() {
            String owner;
            synchronized (this) {
                owner = pending.removeFirst();
                activeOwner = owner;
            }
            try {
                // No lock during database or model work. Move a full batch to the back of the queue.
                if (process.test(owner)) request(owner, false);
            } catch (RuntimeException e) {
                backoff(owner, e);
            } finally {
                synchronized (this) {
                    activeOwner = null;
                    running = false;
                    notifyAll();
                    dispatch();
                }
            }
        }

        private synchronized void backoff(String owner, RuntimeException failure) {
            if (worker.isShutdown()) return;
            log.warn("Local indexing failed ({})", failure.getClass().getSimpleName());
            pending.remove(owner);
            cooling.add(owner);
            worker.schedule(() -> {
                synchronized (this) {
                    cooling.remove(owner);
                    request(owner, false);
                }
            }, 15, TimeUnit.SECONDS);
        }

        synchronized void stop() {
            worker.shutdownNow();
            notifyAll();
        }
    }

    private boolean indexBatch(String owner) {
        var notes = db.sql("SELECT id, title, content, ocr_text, photo_description, image_type IS NOT NULL, content_revision "
                + PENDING + " ORDER BY id LIMIT " + BATCH_SIZE)
                .param("owner", owner).param("model", model)
                .query((rs, n) -> new Note(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5), rs.getBoolean(6), rs.getLong(7))).list();
        boolean progressed = false;
        for (var note : notes) {
            var parts = new ArrayList<Part>();
            for (var text : split(note.content())) parts.add(new Part(text,null,null));
            db.sql("""
                    SELECT a.id,s.ordinal,s.excerpt FROM memory_attachments a
                    JOIN attachment_segments s ON s.attachment_id=a.id
                    WHERE a.owner_name=? AND a.memory_id=? ORDER BY a.ordinal,s.ordinal
                    """).params(owner,note.id()).query((rs,n) ->
                    new Part(rs.getString(3),rs.getLong(1),rs.getInt(2))).list().forEach(segment -> {
                for (var text : split(segment.text()))
                    parts.add(new Part(text,segment.attachmentId(),segment.ordinal()));
            });
            boolean hasSegments = parts.stream().anyMatch(p -> p.attachmentId()!=null);
            if (!hasSegments) {
                for (var text : split(note.ocrText())) parts.add(new Part(text,null,null));
                for (var text : split(note.description())) parts.add(new Part(text,null,null));
            }
            if (parts.isEmpty()) parts.add(new Part(note.title(),null,null));
            var vectors = embedPassages(parts.stream().map(p -> note.title() + "\n" + p.text()).toList(), note);
            if (vectors.size() != parts.size()) continue;
            // Generate outside the lock. Publish only if this exact note still exists.
            boolean published = Boolean.TRUE.equals(transactions.execute(tx -> {
                var unchanged = db.sql("SELECT id FROM memories WHERE id=? AND owner_name=? AND title=? AND content=? AND ocr_text=? AND photo_description=? AND content_revision=? FOR UPDATE")
                        .params(note.id(), owner, note.title(), note.content(), note.ocrText(), note.description(), note.revision()).query(Long.class).optional();
                if (unchanged.isEmpty()) return false;
                db.sql("DELETE FROM note_chunks WHERE memory_id=?").param(note.id()).update();
                for (int i = 0; i < parts.size(); i++) {
                    String excerpt = parts.get(i).text();
                    String lines = json.writeValueAsString(PreparedAnswers.evidenceLines(note.title(), excerpt));
                    db.sql("INSERT INTO note_chunks (memory_id, ordinal, model, excerpt, embedding, answer_lines, attachment_id, segment_ordinal) VALUES (?,?,?,?,CAST(? AS vector),?,?,?)")
                            .params(note.id(), i, model, excerpt, vector(vectors.get(i)), lines, parts.get(i).attachmentId(), parts.get(i).ordinal()).update();
                }
                return true;
            }));
            if (!published) continue;
            progressed = true;
            if (!note.image() && !hasSegments) shortReader.prepare(owner, note.id(), note.title(), note.content());
        }
        return progressed && notes.size() == BATCH_SIZE;
    }

    private List<float[]> embedPassages(List<String> passages, Note note) {
        var vectors = new ArrayList<float[]>(passages.size());
        // Give a waiting lookup a turn between small background requests.
        for (int start = 0; start < passages.size(); start += 2) {
            // A large document can finish indexing after another file on the same
            // note was processed. Stop stale work early and retry the latest revision.
            if (start > 0 && start % 12 == 0 && !db.sql(
                    "SELECT EXISTS(SELECT 1 FROM memories WHERE id=? AND content_revision=?)")
                    .params(note.id(), note.revision()).query(Boolean.class).single()) return List.of();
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
            values = Call.EMBEDDING.trace(() -> embeddings.embed(
                    "Instruct: Given a question, retrieve personal notes that answer it.\nQuery: " + query.text()));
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

    private record Query(String owner, String text) {}
    // This service uses one embedding model for its lifetime. Only question vectors are reusable across note edits.
    private final java.util.Map<Query, String> questionVectors = java.util.Collections.synchronizedMap(
            new java.util.LinkedHashMap<>(32, .75f, true) {
                @Override protected boolean removeEldestEntry(java.util.Map.Entry<Query, String> eldest) {
                    return size() > 128;
                }
            });

    String questionVector(String owner, String question) {
        return questionVectors.computeIfAbsent(new Query(owner, question),
                query -> cache.lookup(owner, model, question, () -> embedQuestion(query)));
    }

    List<Hit> retrieve(String owner, String question) {
        return retrieve(owner,question,null);
    }

    List<Hit> retrieve(String owner,String question,java.util.Set<Long> allowed) {
        if (allowed!=null && allowed.isEmpty()) return List.of();
        String ids = allowed==null ? null : allowed.stream().map(String::valueOf)
                .collect(java.util.stream.Collectors.joining(",","{","}"));
        if (!db.sql("SELECT EXISTS (SELECT 1 FROM memories WHERE owner_name=?)")
                .param(owner).query(Boolean.class).single()) return List.of();
        long start = System.nanoTime();
        String query = questionVector(owner, question);
        long vectorReady = System.nanoTime();
        List<String> terms = keywordTerms(question);
        var han = terms.stream().filter(s -> Character.UnicodeScript.of(s.codePointAt(0)) == Character.UnicodeScript.HAN).toList();
        var hits = Call.SEARCH.trace(() -> db.sql("""
                WITH scores AS (
                    SELECT m.id, m.title, c.ordinal, c.excerpt, c.answer_lines,
                      coalesce(a.kind='image', m.image_type IS NOT NULL AND c.attachment_id IS NULL) AS has_image,
                      c.attachment_id,c.segment_ordinal,a.kind,a.name AS attachment_name,
                      CASE WHEN a.kind='image' THEN a.ordinal+1 ELSE s.position END AS source_position,
                      1 - (c.embedding <=> CAST(:vector AS vector)) AS semantic,
                      ts_rank_cd(to_tsvector('english', concat_ws(' ', m.title, c.excerpt, coalesce(a.alternate_title,m.alternate_title), coalesce(a.alternate_description,''))),
                                 websearch_to_tsquery('english', :words)) AS lexical,
                      (SELECT count(*) FROM regexp_split_to_table(:grams, ' ') g
                       WHERE g <> '' AND strpos(concat_ws(' ', m.title, c.excerpt, coalesce(a.alternate_title,m.alternate_title), coalesce(a.alternate_description,'')), g) > 0) AS overlap,
                      strpos(lower(concat_ws(' ', m.title, c.excerpt, coalesce(a.alternate_title,m.alternate_title), coalesce(a.alternate_description,''))), lower(:question)) > 0 AS exact
                    FROM memories m JOIN note_chunks c ON c.memory_id=m.id
                    LEFT JOIN memory_attachments a ON a.id=c.attachment_id AND a.memory_id=m.id AND a.owner_name=m.owner_name
                    LEFT JOIN attachment_segments s ON s.attachment_id=a.id AND s.ordinal=c.segment_ordinal
                    WHERE m.owner_name=:owner AND c.model=:model
                      AND (CAST(:ids AS bigint[]) IS NULL OR m.id=ANY(CAST(:ids AS bigint[])))
                ), ranked AS (
                    SELECT *, semantic + least(lexical, 0.22) + least(overlap * 0.04, 0.2) + CASE WHEN exact THEN 0.25 ELSE 0 END AS score
                    FROM scores
                ), best AS (
                    SELECT DISTINCT ON (id,attachment_id) * FROM ranked
                    WHERE semantic >= 0.45 - :margin OR lexical > 0 OR overlap > 0 OR exact
                    ORDER BY id, attachment_id, score DESC, ordinal
                ), anchors AS (
                    SELECT * FROM best ORDER BY score DESC,id LIMIT 5
                ), other_script AS (
                    SELECT r.id, r.ordinal, r.semantic, max(r.semantic) OVER () AS peak
                    FROM ranked r CROSS JOIN anchors a
                    WHERE (SELECT count(*) FROM anchors) = 1 AND a.semantic >= 0.45 - :margin
                      AND (r.excerpt ~ '[㐀-鿿]') <> (a.excerpt ~ '[㐀-鿿]')
                ), possible_extra AS (
                    SELECT DISTINCT ON (id) * FROM ranked
                    WHERE id NOT IN (SELECT id FROM best)
                      AND ((semantic >= 0.30 - :margin AND EXISTS (SELECT 1 FROM anchors WHERE score >= 0.50 - :margin)
                           AND semantic >= (SELECT max(semantic) FROM anchors) - 0.27 - :margin)
                           OR (id,ordinal) IN (SELECT id,ordinal FROM other_script
                               WHERE semantic >= 0.25 AND semantic >= 0.9 * peak))
                    ORDER BY id, score DESC, ordinal
                ), extra AS (
                    SELECT s.* FROM possible_extra s
                    WHERE ((SELECT count(*) FROM anchors)=1
                        AND (s.excerpt ~ '[㐀-鿿]') <> (SELECT p.excerpt ~ '[㐀-鿿]' FROM anchors p LIMIT 1))
                    OR EXISTS (
                        SELECT 1 FROM anchors p
                        JOIN note_chunks pc ON pc.memory_id=p.id AND pc.ordinal=p.ordinal AND pc.model=:model
                        JOIN note_chunks sc ON sc.memory_id=s.id AND sc.ordinal=s.ordinal AND sc.model=:model
                        -- Lexical evidence can make a note a useful neighbor even if
                        -- its vector alone falls short. Keep the same semantic safeguards
                        -- on the added passage and on its distance from this anchor.
                        WHERE p.score >= 0.45 - :margin AND (sc.embedding <=> pc.embedding) <= 0.55 + :margin)
                ), nearest AS (
                    -- Give unfamiliar wording a chance even when no passage clears the normal cutoffs.
                    SELECT DISTINCT ON (id) * FROM ranked
                    WHERE NOT EXISTS (SELECT 1 FROM best)
                      AND semantic >= (SELECT max(semantic) FROM ranked) - 0.04
                    ORDER BY id, semantic DESC, ordinal
                ), candidates AS (
                    SELECT *, false AS supplementary FROM best
                    UNION ALL SELECT *, true FROM extra
                    UNION ALL SELECT *, true FROM nearest
                )
                SELECT id,title,excerpt,semantic,answer_lines,has_image,supplementary,attachment_id,segment_ordinal,kind,attachment_name,source_position FROM candidates ORDER BY score DESC,id
                """).param("ids",ids).param("margin", RECALL_MARGIN).param("words", String.join(" OR ", terms)).param("grams", String.join(" ", han))
                .param("vector", query).param("question", question).param("owner", owner).param("model", model)
                .query((rs, n) -> new Hit(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getDouble(4),
                        rs.getString(5) == null ? List.of() : List.of(json.readValue(rs.getString(5), String[].class)), rs.getBoolean(6), rs.getBoolean(7),origin(rs))).list());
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
                SELECT m.id,c.ordinal,m.title,c.excerpt,c.answer_lines,
                    coalesce(a.kind='image',m.image_type IS NOT NULL AND c.attachment_id IS NULL),
                    c.attachment_id,c.segment_ordinal,a.kind,a.name AS attachment_name,
                    CASE WHEN a.kind='image' THEN a.ordinal+1 ELSE s.position END AS source_position
                FROM memories m JOIN note_chunks c ON c.memory_id=m.id
                    LEFT JOIN memory_attachments a ON a.id=c.attachment_id AND a.memory_id=m.id AND a.owner_name=m.owner_name
                    LEFT JOIN attachment_segments s ON s.attachment_id=a.id AND s.ordinal=c.segment_ordinal
                WHERE m.owner_name=? AND c.model=? AND m.id<=? AND (m.id,c.ordinal)>(?,?)
                ORDER BY m.id,c.ordinal LIMIT 16
                """).params(owner, model, lastId, afterId, afterOrdinal).query((rs,n) ->
                new Passage(rs.getInt(2), new Hit(rs.getLong(1), rs.getString(3), rs.getString(4), 0,
                        rs.getString(5) == null ? List.of() : List.of(json.readValue(rs.getString(5), String[].class)),
                        rs.getBoolean(6), true, origin(rs)))).list();
    }

    // When a short document is the only match, read its positions together.
    // The caller keeps the ranked path if even one passage exceeds the budget.
    List<Hit> relatedSegments(String owner, long id) {
        return scanPage(owner,id,id,-1).stream().map(Passage::hit).toList();
    }

    boolean stillCurrent(String owner, Hit hit) {
        if (hit.origin()!=null) {
            Origin source = hit.origin();
            return db.sql("""
                    SELECT EXISTS(SELECT 1 FROM memories m
                        JOIN memory_attachments a ON a.memory_id=m.id AND a.owner_name=m.owner_name
                        JOIN attachment_segments s ON s.attachment_id=a.id
                        WHERE m.owner_name=? AND m.id=? AND m.title=? AND a.id=? AND s.ordinal=?
                        AND (CASE WHEN a.kind='image' THEN a.ordinal+1 ELSE s.position END)=?
                        AND strpos(s.excerpt,?)>0)
                    """).params(owner,hit.id(),hit.title(),source.attachmentId(),source.ordinal(),
                            source.position(),hit.excerpt()).query(Boolean.class).single();
        }
        return db.sql("""
                SELECT EXISTS(SELECT 1 FROM memories WHERE owner_name=? AND id=? AND title=?
                       AND (strpos(content, ?) > 0 OR strpos(ocr_text, ?) > 0 OR strpos(photo_description, ?) > 0 OR title=?))
                """).params(owner, hit.id(), hit.title(), hit.excerpt(), hit.excerpt(), hit.excerpt(), hit.excerpt()).query(Boolean.class).single();
    }
}
