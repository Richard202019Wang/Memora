package com.memora.memory;

import java.time.Instant;
import java.sql.Timestamp;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
class PhotoAnalysisWorker {
    private static final Logger log = LoggerFactory.getLogger(PhotoAnalysisWorker.class);
    private final JdbcClient db;
    private final TransactionTemplate transactions;
    private final LocalOcr ocr;
    private final PhotoCaptioner vision;

    PhotoAnalysisWorker(JdbcClient db, TransactionTemplate transactions, LocalOcr ocr, PhotoCaptioner vision) {
        this.db = db;
        this.transactions = transactions;
        this.ocr = ocr;
        this.vision = vision;
    }

    record Job(long id, byte[] bytes, String language, int attempts, String token, boolean translate, String title, String description) {}

    @Scheduled(fixedDelay = 2000)
    void processNext() {
        Job job = transactions.execute(tx -> {
            var next = db.sql("""
                    SELECT m.id,CASE WHEN m.translate_caption THEN NULL ELSE (
                        SELECT o.image_bytes FROM image_originals o
                        WHERE o.owner_name=m.owner_name AND o.digest=m.image_digest
                    ) END,m.analysis_language,m.analysis_attempts,m.translate_caption,m.title,m.photo_description FROM memories m
                    WHERE analysis_status='pending' AND analysis_due <= CURRENT_TIMESTAMP
                    ORDER BY analysis_due,id LIMIT 1 FOR UPDATE SKIP LOCKED
                    """).query((r, n) -> new Job(r.getLong(1), r.getBytes(2), r.getString(3),
                            r.getInt(4), UUID.randomUUID().toString(), r.getBoolean(5), r.getString(6), r.getString(7))).optional();
            if (next.isEmpty()) return null;
            Job claimed = next.get();
            // The lease outlasts the bounded inference request and survives a process restart.
            db.sql("UPDATE memories SET analysis_due=?, analysis_token=? WHERE id=?")
                    .params(afterSeconds(660), claimed.token(), claimed.id()).update();
            return claimed;
        });
        if (job == null) return;
        try {
            if (job.translate()) {
                String target = job.description().startsWith("照片：") ? "en" : "zh";
                var translated = vision.translate(job.title(), job.description(), target);
                db.sql("""
                        UPDATE memories SET content_revision=content_revision+1, alternate_language=?,alternate_title=CASE WHEN title=? AND alternate_title=title THEN ? ELSE '' END,
                        alternate_description=?,translate_caption=FALSE,analysis_status='ready',analysis_due=NULL
                        WHERE id=? AND analysis_token=?
                        """).params(target, job.title(), translated.alternateTitle(), translated.alternateDescription(),
                        job.id(), job.token()).update();
                return;
            }
            String recognized = ocr.recognize(job.bytes());
            db.sql("UPDATE memories SET content_revision=content_revision+1, ocr_text=? WHERE id=? AND analysis_token=?")
                    .params(recognized, job.id(), job.token()).update();
            String placeholder = job.language().equals("zh") ? "照片" : "Photo";
            var caption = job.language().isEmpty() ? new PhotoCaptioner.Caption("", "", "", "")
                    : vision.describe(job.bytes(), job.language());
            db.sql("""
                    UPDATE memories SET content_revision=content_revision+1, alternate_language=CASE WHEN analysis_language='zh' THEN 'en'
                    WHEN analysis_language='en' THEN 'zh' ELSE alternate_language END,
                    alternate_title=CASE WHEN title=? AND analysis_language<>'' THEN ? ELSE alternate_title END,
                    alternate_description=CASE WHEN analysis_language<>'' THEN ? ELSE alternate_description END,
                    title=CASE WHEN title=? AND analysis_language<>'' THEN ? ELSE title END,
                    photo_description=CASE WHEN analysis_language='' THEN photo_description ELSE ? END, analysis_status='ready', analysis_due=NULL
                    WHERE id=? AND analysis_token=?
                    """).params(placeholder, caption.alternateTitle(), caption.alternateDescription(), placeholder, caption.title(), caption.description(), job.id(), job.token()).update();
        } catch (Exception e) {
            log.warn("Photo analysis attempt {} failed for note {} ({})", job.attempts()+1, job.id(), e.getClass().getSimpleName());
            db.sql("""
                    UPDATE memories SET analysis_status=?, analysis_due=?, analysis_attempts=analysis_attempts+1
                    WHERE id=? AND analysis_token=?
                    """).params(job.attempts() >= 2 ? "failed" : "pending", afterSeconds(30L << job.attempts()),
                    job.id(), job.token()).update();
        }
    }

    private static Timestamp afterSeconds(long seconds) {
        return Timestamp.from(Instant.now().plusSeconds(seconds));
    }
}
