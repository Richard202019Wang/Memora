package com.memora.memory;

import com.memora.media.MediaExtractor;
import com.memora.media.MediaExtractor.Segment;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

/** A single bounded processor for immutable attachments. No model or network call holds a database lock. */
@Service
class PhotoAnalysisWorker {
    private static final Logger log = LoggerFactory.getLogger(PhotoAnalysisWorker.class);
    private final JdbcClient db;
    private final TransactionTemplate transactions;
    private final LocalOcr ocr;
    private final PhotoCaptioner vision;
    private final MediaExtractor media;
    private final ImageStore blobs;
    private final ApplicationEventPublisher events;

    @Autowired
    PhotoAnalysisWorker(JdbcClient db, TransactionTemplate transactions, LocalOcr ocr, PhotoCaptioner vision,
                        MediaExtractor media, ApplicationEventPublisher events,
                        @Value("${memora.storage.image-quota-bytes:0}") long quota) {
        this.db = db;
        this.transactions = transactions;
        this.ocr = ocr;
        this.vision = vision;
        this.media = media;
        this.events = events;
        this.blobs = new ImageStore(db, quota);
    }

    PhotoAnalysisWorker(JdbcClient db, TransactionTemplate transactions, LocalOcr ocr, PhotoCaptioner vision) {
        this(db, transactions, ocr, vision, null, event -> {}, 0);
    }

    private record Job(long id, long note, String owner, String kind, String url, String language, int attempts,
                       String token, boolean translate, String title, String ocr, String description) {}

    private Job claim() {
        var next = db.sql("""
                SELECT id,memory_id,owner_name,kind,source_url,analysis_language,analysis_attempts,
                    translate_caption,generated_title,ocr_text,photo_description
                FROM memory_attachments WHERE analysis_status='pending' AND analysis_due<=CURRENT_TIMESTAMP
                ORDER BY analysis_due,id LIMIT 1 FOR UPDATE SKIP LOCKED
                """).query((r, i) -> new Job(r.getLong(1), r.getLong(2), r.getString(3), r.getString(4),
                        r.getString(5), r.getString(6), r.getInt(7), UUID.randomUUID().toString(),
                        r.getBoolean(8), r.getString(9), r.getString(10), r.getString(11))).optional();
        if (next.isEmpty()) return null;
        Job job = next.get();
        // Longer than OCR plus the model timeout. A later worker can reclaim interrupted tasks.
        db.sql("UPDATE memory_attachments SET analysis_due=?,analysis_token=? WHERE id=?")
                .params(after(660), job.token(), job.id()).update();
        return job;
    }

    @Scheduled(fixedDelay = 1000)
    void processNext() {
        Job job = transactions.execute(tx -> claim());
        if (job == null) return;
        String recognized = job.ocr();
        try {
            if (job.kind().equals("web")) {
                var article = media.web(job.url());
                byte[] text = article.text().getBytes(StandardCharsets.UTF_8);
                transactions.executeWithoutResult(tx -> {
                    if (!lock(job)) return;
                    long before = blobs.usage(job.owner()).usedBytes();
                    byte[] digest = blobs.store(job.owner(), text);
                    blobs.check(job.owner(), before);
                    db.sql("UPDATE memory_attachments SET digest=?,generated_title=?,photo_description=? WHERE id=?")
                            .params(digest, limited(article.title()), article.summary(), job.id()).update();
                    Attachments.enforceSize(db, job.note());
                    finish(job, article.segments(), false, false);
                });
                return;
            }
            if (job.translate()) {
                String target = job.description().startsWith("照片：") ? "en" : "zh";
                var caption = vision.translate(job.title(), job.description(), target);
                image(job, recognized, caption, target, false);
                return;
            }
            var bytes = db.sql("""
                    SELECT o.image_bytes FROM image_originals o JOIN memory_attachments a
                    ON a.owner_name=o.owner_name AND a.digest=o.digest
                    WHERE a.owner_name=? AND a.id=? AND a.analysis_token=?
                    """).params(job.owner(), job.id(), job.token()).query(byte[].class).optional();
            if (bytes.isEmpty()) return;
            if (job.kind().equals("image")) {
                recognized = ocr.recognize(bytes.get());
                var caption = job.language().isEmpty()
                        ? new PhotoCaptioner.Caption(job.title(), job.description(), "", "")
                        : vision.describe(bytes.get(), job.language());
                String alternate = job.language().equals("zh") ? "en" : job.language().isEmpty() ? "" : "zh";
                image(job, recognized, caption, alternate, false);
            } else {
                var parsed = job.kind().equals("pdf") ? media.pdf(bytes.get()) : media.voice(bytes.get());
                transactions.executeWithoutResult(tx -> {
                    if (lock(job)) finish(job, parsed.segments(), false, false);
                });
            }
        } catch (Exception e) {
            log.warn("Attachment processing attempt {} failed for {} ({})", job.attempts()+1, job.id(), e.getClass().getSimpleName());
            // Preserve a successful OCR pass even if the vision model is offline.
            if (job.kind().equals("image") && !job.translate() && !recognized.isBlank()) {
                image(job, recognized, new PhotoCaptioner.Caption(job.title(), job.description(), "", ""), "", true);
            } else {
                boolean terminal = e instanceof ResponseStatusException ex &&
                        (ex.getStatusCode().value() == 507 || ex.getStatusCode().is4xxClientError() && ex.getStatusCode().value() != 429);
                transactions.executeWithoutResult(tx -> {
                    if (lock(job)) finish(job, null, true, terminal);
                });
            }
        }
    }

    // Lock in the same order as user edits. A replacement, deletion or expired
    // lease cannot receive stale derivations from a previously running request.
    private boolean lock(Job job) {
        blobs.lock(job.owner());
        if (db.sql("SELECT id FROM memories WHERE owner_name=? AND id=? FOR UPDATE")
                .params(job.owner(), job.note()).query(Long.class).optional().isEmpty()) return false;
        return db.sql("""
                SELECT id FROM memory_attachments WHERE owner_name=? AND memory_id=? AND id=?
                AND analysis_token=? AND analysis_status='pending' FOR UPDATE
                """).params(job.owner(), job.note(), job.id(), job.token()).query(Long.class).optional().isPresent();
    }

    private void image(Job job, String ocrText, PhotoCaptioner.Caption caption, String target, boolean failed) {
        String text = java.util.stream.Stream.of(ocrText, caption.description(), caption.alternateDescription())
                .filter(s -> !s.isBlank()).collect(Collectors.joining("\n"));
        transactions.executeWithoutResult(tx -> {
            if (!lock(job)) return;
            db.sql("""
                    UPDATE memory_attachments SET ocr_text=?,generated_title=?,photo_description=?,
                        alternate_language=?,alternate_title=?,alternate_description=?,translate_caption=FALSE WHERE id=?
                    """).params(ocrText, caption.title(), caption.description(), target, caption.alternateTitle(),
                            caption.alternateDescription(), job.id()).update();
            finish(job, text.isBlank() ? List.of() : List.of(new Segment(1, text)), failed, false);
        });
    }

    private void finish(Job job, List<Segment> segments, boolean failed, boolean terminal) {
        if (segments != null) {
            db.sql("DELETE FROM attachment_segments WHERE attachment_id=?").param(job.id()).update();
            // Batch long transcripts instead of issuing one round trip for every utterance.
            for (int start = 0; start < segments.size(); start += 64) {
                int end = Math.min(start + 64, segments.size());
                String values = String.join(",", java.util.Collections.nCopies(end - start, "(?,?,?,?)"));
                var insert = db.sql("INSERT INTO attachment_segments(attachment_id,ordinal,position,excerpt) VALUES " + values);
                for (int ordinal = start; ordinal < end; ordinal++) {
                    var segment = segments.get(ordinal);
                    insert.params(job.id(), ordinal, segment.position(), segment.text());
                }
                insert.update();
            }
        }
        boolean retry = failed && !terminal && job.attempts() < 2;
        db.sql("""
                UPDATE memory_attachments SET analysis_status=?,analysis_due=?,analysis_attempts=?,
                    analysis_token='' WHERE id=?
                """).params(retry ? "pending" : failed ? "failed" : "ready",
                        retry ? after(30L<<job.attempts()) : null, job.attempts()+1, job.id()).update();
        Attachments.refresh(db, job.note());
        events.publishEvent(new MemoryService.Saved(job.owner()));
    }

    private static Timestamp after(long seconds) {
        return Timestamp.from(Instant.now().plusSeconds(seconds));
    }

    private static String limited(String value) {
        if (value.length() <= 120) return value;
        return value.substring(0, Character.isHighSurrogate(value.charAt(119)) ? 119 : 120);
    }
}
