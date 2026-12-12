package com.memora.memory;

import java.util.List;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class MemoryService {
    private static final RowMapper<Memory> ROW = (row, index) -> new Memory(
            row.getLong("id"), row.getString("title"), row.getString("content"),
            row.getTimestamp("created_at").toInstant(), row.getString("image_type") != null, row.getString("ocr_text"), row.getString("photo_description"), row.getString("analysis_status"),
            row.getString("alternate_language"), row.getString("alternate_title"), row.getString("alternate_description"));

    private static final String FIELDS = "id, title, content, created_at, image_type, ocr_text, photo_description, analysis_status, alternate_language, alternate_title, alternate_description";

    private final JdbcClient db;
    private final long imageQuotaBytes;

    public record Saved(String owner) {}
    public record CollectionOpened(String owner, List<Memory> notes) {}
    private final org.springframework.context.ApplicationEventPublisher events;

    public MemoryService(JdbcClient db, org.springframework.context.ApplicationEventPublisher events,
                         @Value("${memora.storage.image-quota-bytes:0}") long imageQuotaBytes) {
        if (imageQuotaBytes < 0) throw new IllegalArgumentException("Image quota cannot be negative");
        this.imageQuotaBytes = imageQuotaBytes;
        this.events = events;
        this.db = db;
    }

    record ImageUsage(long usedBytes, long imageCount, long quotaBytes) {}

    ImageUsage imageUsage(String owner) {
        return db.sql("""
                SELECT COALESCE(SUM(OCTET_LENGTH(image_bytes)), 0), COUNT(*)
                FROM memories WHERE owner_name=? AND image_type IS NOT NULL
                """).param(owner).query((rs, i) -> new ImageUsage(rs.getLong(1), rs.getLong(2), imageQuotaBytes)).single();
    }

    // Serialize competing uploads before either transaction inserts or locks a note.
    private void lockForUpload(String owner, LocalOcr.Image image) {
        if (image != null && imageQuotaBytes > 0) {
            db.sql("SELECT username FROM accounts WHERE username=? FOR UPDATE").param(owner).query(String.class).single();
        }
    }

    private void requireSpace(String owner, LocalOcr.Image image, long previousBytes) {
        if (image == null || imageQuotaBytes == 0) return;
        long growth = image.bytes().length - previousBytes;
        // If the administrator lowered the limit, allow users to reduce usage.
        if (growth > 0 && imageUsage(owner).usedBytes() > imageQuotaBytes - growth) {
            throw new ResponseStatusException(HttpStatus.INSUFFICIENT_STORAGE, "Image quota exceeded");
        }
    }

    @Transactional
    public Memory create(String owner, CreateMemoryRequest request) {
        return create(owner, request, null);
    }

    @Transactional
    public Memory create(String owner, CreateMemoryRequest request, LocalOcr.Image image) {
        requireBodyOrImage(request, image != null);
        lockForUpload(owner, image);
        requireSpace(owner, image, 0);
        var key = new GeneratedKeyHolder();
        db.sql("INSERT INTO memories (owner_name, title, content) VALUES (?, ?, ?)")
                .params(owner, request.title().strip(), request.content().strip())
                .update(key, "id");
        long id = key.getKey().longValue();
        if (image != null) saveImage(owner, id, image);
        events.publishEvent(new Saved(owner));
        return find(owner, id).orElseThrow();
    }

    public List<Memory> recent(String owner) {
        var notes = db.sql("SELECT " + FIELDS + " FROM memories WHERE owner_name = ? ORDER BY id DESC LIMIT 20")
                .param(owner).query(ROW).list();
        events.publishEvent(new CollectionOpened(owner, notes));
        return notes;
    }

    public record Page(List<Memory> notes, boolean more) {}

    // Keyset pagination keeps page boundaries stable when another device adds notes.
    public Page browse(String owner, String query, String type, Long before) {
        String filter = switch (type) {
            case "photos" -> " AND image_type IS NOT NULL";
            case "text" -> " AND image_type IS NULL";
            default -> "";
        };
        if (!query.isEmpty()) {
            filter += " AND POSITION(LOWER(CAST(? AS VARCHAR)) IN LOWER(CONCAT_WS(CHR(10), title, content, "
                    + "ocr_text, photo_description, alternate_title, alternate_description))) > 0";
        }
        var request = db.sql("SELECT " + FIELDS + " FROM memories WHERE owner_name = ? AND id < ?"
                + filter + " ORDER BY id DESC LIMIT 21")
                .params(owner, before == null ? Long.MAX_VALUE : before);
        if (!query.isEmpty()) request = request.param(query);
        var result = request.query(ROW).list();
        var notes = List.copyOf(result.subList(0, Math.min(result.size(), 20)));
        if (before == null && query.isEmpty() && type.equals("all")) {
            events.publishEvent(new CollectionOpened(owner, notes));
        }
        return new Page(notes, result.size() > 20);
    }

    public Optional<Memory> find(String owner, long id) {
        return db.sql("SELECT " + FIELDS + " FROM memories WHERE owner_name = ? AND id = ?")
                .params(owner, id).query(ROW).optional();
    }

    @Transactional
    public Optional<Memory> update(String owner, long id, CreateMemoryRequest input) {
        return update(owner, id, input, null);
    }

    @Transactional
    public Optional<Memory> update(String owner, long id, CreateMemoryRequest input, LocalOcr.Image image) {
        lockForUpload(owner, image);
        record Attachment(boolean present, long size) {}
        var current = db.sql("""
                SELECT image_type IS NOT NULL, OCTET_LENGTH(image_bytes)
                FROM memories WHERE owner_name=? AND id=? FOR UPDATE
                """).params(owner, id).query((rs, n) -> new Attachment(rs.getBoolean(1), rs.getLong(2))).optional();
        if (current.isEmpty()) return Optional.empty();
        requireBodyOrImage(input, image != null || current.get().present());
        requireSpace(owner, image, current.get().size());
        if (image != null) saveImage(owner, id, image);
        int count = db.sql("UPDATE memories SET content_revision=content_revision+1, alternate_title=CASE WHEN title=? THEN alternate_title ELSE '' END, title = ?, content = ? WHERE owner_name = ? AND id = ?")
                .params(input.title().strip(), input.title().strip(), input.content().strip(), owner, id).update();
        if (count == 0) return Optional.empty();
        events.publishEvent(new Saved(owner));
        return find(owner, id);
    }

    private void requireBodyOrImage(CreateMemoryRequest input, boolean hasImage) {
        if (!hasImage && input.content().isBlank()) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_REQUEST);
        }
    }

    private void saveImage(String owner, long id, LocalOcr.Image image) {
        boolean queued = image.language() != null;
        db.sql("""
                UPDATE memories SET image_type=?, image_bytes=?, ocr_text=?, photo_description='',
                alternate_language='', alternate_title='', alternate_description='', translate_caption=FALSE,
                analysis_status=?, analysis_token=?, analysis_language=?, analysis_due=CURRENT_TIMESTAMP,
                analysis_attempts=0 WHERE owner_name=? AND id=?
                """).params(image.type(), image.bytes(), image.text(), queued ? "pending" : "ready",
                java.util.UUID.randomUUID().toString(), queued ? image.language() : "", owner, id).update();
    }

    boolean retryAnalysis(String owner, long id) {
        return db.sql("""
                UPDATE memories SET analysis_status='pending', analysis_attempts=0, analysis_due=CURRENT_TIMESTAMP
                WHERE owner_name=? AND id=? AND analysis_status='failed'
                """).params(owner, id).update() == 1;
    }

    public record Original(String type, byte[] bytes) {}

    public Optional<Original> original(String owner, long id) {
        return db.sql("SELECT image_type,image_bytes FROM memories WHERE id=? AND owner_name=? AND image_type IS NOT NULL")
                .params(id, owner).query((rs, i) -> new Original(rs.getString(1), rs.getBytes(2))).optional();
    }

    public boolean delete(String owner, long id) {
        return db.sql("DELETE FROM memories WHERE owner_name = ? AND id = ?")
                .params(owner, id).update() == 1;
    }
}
