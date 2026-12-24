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
            row.getString("alternate_language"), row.getString("alternate_title"), row.getString("alternate_description"),
            row.getBoolean("favorite"), row.getBoolean("voice"), row.getLong("content_revision"), row.getLong("edit_revision"),
            row.getString("purpose"), row.getString("chosen_purpose") != null, row.getLong("purpose_revision"),
            row.getLong("organized_revision") == row.getLong("content_revision"), List.of(),
            row.getString("source_provider") == null ? null : new Memory.Source(row.getString("source_provider"),
                    row.getString("source_author"),row.getString("source_link"),row.getString("source_kind")));

    private static final String PURPOSE =
            "COALESCE(chosen_purpose, CASE WHEN organized_revision=content_revision THEN suggested_purpose END)";
    private static final String FIELDS = "id, title, content, created_at, image_type, ocr_text, photo_description, analysis_status, alternate_language, alternate_title, alternate_description, favorite, voice, content_revision, edit_revision,"
            + "source_provider,source_author,source_link,source_kind,chosen_purpose,purpose_revision,organized_revision," + PURPOSE + " AS purpose";

    private final JdbcClient db;
    private final ImageStore images;
    private final Attachments attachments;

    public record Saved(String owner) {}
    public record CollectionOpened(String owner, List<Memory> notes) {}
    private final org.springframework.context.ApplicationEventPublisher events;

    public MemoryService(JdbcClient db, org.springframework.context.ApplicationEventPublisher events,
                         @Value("${memora.storage.image-quota-bytes:0}") long imageQuotaBytes) {
        if (imageQuotaBytes < 0) throw new IllegalArgumentException("Image quota cannot be negative");
        this.images = new ImageStore(db, imageQuotaBytes);
        this.attachments = new Attachments(db, images);
        this.events = events;
        this.db = db;
    }

    record ImageUsage(long usedBytes, long imageCount, long quotaBytes, long attachmentCount) {}

    ImageUsage imageUsage(String owner) {
        return images.usage(owner);
    }

    @Transactional
    public Memory create(String owner, CreateMemoryRequest request) {
        return create(owner, request, null);
    }

    @Transactional
    public Memory create(String owner, CreateMemoryRequest request, LocalOcr.Image image) {
        return create(owner, request, image, false);
    }

    @Transactional
    public Memory create(String owner, CreateMemoryRequest request, LocalOcr.Image image, boolean voice) {
        requireBodyOrImage(request, image != null);
        if (image != null) images.lock(owner);
        boolean auto = image != null && image.language() != null && !image.language().isEmpty();
        long id = insert(owner, request, voice, auto);
        if (image != null) attachments.replaceCover(owner, id, image);
        return saved(owner, id);
    }

    private long insert(String owner, CreateMemoryRequest request, boolean voice, boolean autoTitle) {
        var key = new GeneratedKeyHolder();
        db.sql("INSERT INTO memories (owner_name,title,content,voice,voice_transcript,auto_title) VALUES (?,?,?,?,?,?)")
                .params(owner, request.title().strip(), request.content().strip(), voice, voice, autoTitle).update(key, "id");
        return key.getKey().longValue();
    }

    private Memory saved(String owner, long id) {
        events.publishEvent(new Saved(owner));
        return find(owner, id).orElseThrow();
    }

    @Transactional
    public Memory createAttached(String owner, CreateMemoryRequest request, boolean voice, boolean autoTitle,
                                 List<Attachments.Slot> slots) {
        requireBodyOrImage(request, !slots.isEmpty());
        images.lock(owner);
        long id = insert(owner, request, voice, autoTitle);
        attachments.replace(owner, id, slots);
        return saved(owner, id);
    }

    @Transactional
    public Optional<Memory> updateAttached(String owner, long id, long revision, CreateMemoryRequest input,
                                            boolean autoTitle, boolean titleUnchanged, List<Attachments.Slot> slots) {
        images.lock(owner);
        if (!lockForEdit(owner, id, revision)) return Optional.empty();
        requireBodyOrImage(input, !slots.isEmpty());
        // Only explicit title edits should suppress a later caption from the worker.
        String title = input.title().strip();
        db.sql("""
                UPDATE memories SET edit_revision=edit_revision+1,
                    auto_title=CASE WHEN ? THEN auto_title ELSE ? END,
                    title=CASE WHEN ? THEN title ELSE ? END,content=? WHERE id=? AND owner_name=?
                """).params(titleUnchanged, autoTitle, titleUnchanged, title, input.content().strip(), id, owner).update();
        attachments.replace(owner, id, slots);
        return Optional.of(saved(owner, id));
    }

    public List<Memory> recent(String owner) {
        var notes = db.sql("SELECT " + FIELDS + " FROM memories WHERE owner_name = ? ORDER BY id DESC LIMIT 20")
                .param(owner).query(ROW).list();
        notes = attachments.include(owner, notes, false);
        events.publishEvent(new CollectionOpened(owner, notes));
        return notes;
    }

    public record Page(List<Memory> notes, boolean more) {}

    // Keyset pagination keeps page boundaries stable when another device adds notes.
    public Page browse(String owner, String query, String type, Long before) {
        return browse(owner, query, type, before, "");
    }

    public Page browse(String owner, String query, String type, Long before, String purpose) {
        return browse(owner, query, type, before, purpose, "");
    }

    public Page browse(String owner, String query, String type, Long before, String purpose, String source) {
        String filter = switch (type) {
            case "photos" -> " AND image_type IS NOT NULL";
            case "text" -> " AND image_type IS NULL AND voice = FALSE";
            case "voice" -> " AND voice = TRUE";
            case "favorites" -> " AND favorite = TRUE";
            default -> "";
        };
        if (!query.isEmpty()) {
            filter += """
                     AND (POSITION(LOWER(CAST(? AS VARCHAR)) IN LOWER(CONCAT_WS(CHR(10), title, content,
                          ocr_text, photo_description, alternate_title, alternate_description, source_provider, source_author, source_link))) > 0 OR EXISTS
                          (SELECT 1 FROM memory_attachments a LEFT JOIN attachment_segments s ON s.attachment_id=a.id
                           WHERE a.memory_id=memories.id AND a.owner_name=memories.owner_name AND
                           POSITION(LOWER(CAST(? AS VARCHAR)) IN LOWER(CONCAT_WS(CHR(10),a.name,a.source_url,
                               a.generated_title,a.alternate_title,s.excerpt)))>0))
                    """;
        }
        if (!purpose.isEmpty()) filter += " AND COALESCE(" + PURPOSE + ",'other') = ?";
        if (source.equals("local")) filter += " AND source_provider IS NULL";
        else if (source.equals("imported")) filter += " AND source_provider IS NOT NULL";
        else if (!source.isEmpty()) filter += " AND source_provider=?";
        var request = db.sql("SELECT " + FIELDS + " FROM memories WHERE owner_name = ? AND id < ?"
                + filter + " ORDER BY id DESC LIMIT 21")
                .params(owner, before == null ? Long.MAX_VALUE : before);
        if (!query.isEmpty()) request = request.params(query, query);
        if (!purpose.isEmpty()) request = request.param(purpose);
        if (!source.isEmpty() && !source.equals("local") && !source.equals("imported")) request = request.param(source);
        var result = request.query(ROW).list();
        var notes = attachments.include(owner, result.subList(0, Math.min(result.size(), 20)), false);
        if (before == null && query.isEmpty() && type.equals("all") && source.isEmpty()) {
            events.publishEvent(new CollectionOpened(owner, notes));
        }
        return new Page(notes, result.size() > 20);
    }

    public Optional<Memory> find(String owner, long id) {
        return db.sql("SELECT " + FIELDS + " FROM memories WHERE owner_name = ? AND id = ?")
                .params(owner, id).query(ROW).optional()
                .map(note -> attachments.include(owner, List.of(note), true).getFirst());
    }

    @Transactional
    public Optional<Memory> update(String owner, long id, CreateMemoryRequest input) {
        return update(owner, id, input, null, null);
    }

    @Transactional
    public Optional<Memory> update(String owner, long id, CreateMemoryRequest input, LocalOcr.Image image) {
        return update(owner, id, input, image, null);
    }

    // Compare under the same lock as the write. The optional token keeps older
    // clients working and uses only user edits, so extraction never loses a draft.
    private boolean lockForEdit(String owner, long id, Long expected) {
        var current = db.sql("SELECT edit_revision FROM memories WHERE owner_name=? AND id=? FOR UPDATE")
                .params(owner, id).query(Long.class).optional();
        if (current.isEmpty()) return false;
        if (expected != null && !expected.equals(current.get())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "The note has changed");
        }
        return true;
    }

    @Transactional
    public Optional<Memory> update(String owner, long id, CreateMemoryRequest input,
                                   LocalOcr.Image image, Long revision) {
        if (image != null) images.lock(owner);
        if (!lockForEdit(owner, id, revision)) return Optional.empty();
        boolean attached = image != null || db.sql("SELECT EXISTS(SELECT 1 FROM memory_attachments WHERE memory_id=?)")
                .param(id).query(Boolean.class).single();
        requireBodyOrImage(input, attached);
        var title = input.title().strip();
        db.sql("""
                UPDATE memories SET content_revision=content_revision+1,edit_revision=edit_revision+1,
                   auto_title=CASE WHEN title=? THEN auto_title ELSE FALSE END,
                   alternate_title=CASE WHEN title=? THEN alternate_title ELSE '' END,
                   title=?,content=? WHERE owner_name=? AND id=?
                """).params(title, title, title, input.content().strip(), owner, id).update();
        if (image != null) {
            db.sql("UPDATE memories SET auto_title=? WHERE id=?")
                    .params(image.language() != null && !image.language().isEmpty(), id).update();
            attachments.replaceCover(owner, id, image);
        }
        return Optional.of(saved(owner, id));
    }

    private void requireBodyOrImage(CreateMemoryRequest input, boolean hasImage) {
        if (!hasImage && input.content().isBlank()) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_REQUEST);
        }
    }

    // A preference change leaves the content revision, corrections and index intact.
    boolean setFavorite(String owner, long id, boolean favorite) {
        return db.sql("UPDATE memories SET favorite=? WHERE owner_name=? AND id=?")
                .params(favorite, owner, id).update() == 1;
    }

    @Transactional
    public boolean retryAnalysis(String owner, long id) {
        return retryAnalysis(owner, id, null);
    }

    @Transactional
    public boolean retryAnalysis(String owner, long id, Long attachment) {
        if (db.sql("SELECT id FROM memories WHERE owner_name=? AND id=? FOR UPDATE")
                .params(owner, id).query(Long.class).optional().isEmpty()) return false;
        var sql = """
                UPDATE memory_attachments SET analysis_status='pending',analysis_attempts=0,analysis_due=CURRENT_TIMESTAMP
                WHERE owner_name=? AND memory_id=? AND analysis_status='failed'
                """ + (attachment == null ? "" : " AND id=?");
        var statement = db.sql(sql).params(owner, id);
        if (attachment != null) statement = statement.param(attachment);
        if (statement.update() == 0) return false;
        db.sql("UPDATE memories SET analysis_status='pending' WHERE id=?").param(id).update();
        return true;
    }

    public record Original(String type, byte[] bytes) {}

    public Optional<Original> original(String owner, long id) {
        return db.sql("""
                SELECT m.image_type, o.image_bytes FROM memories m JOIN image_originals o
                ON m.owner_name=o.owner_name AND m.image_digest=o.digest
                WHERE m.id=? AND m.owner_name=?
                """)
                .params(id, owner).query((rs, i) -> new Original(rs.getString(1), rs.getBytes(2))).optional();
    }

    @Transactional
    public boolean delete(String owner, long id) {
        return delete(owner, id, null);
    }

    @Transactional
    public boolean delete(String owner, long id, Long revision) {
        images.lock(owner);
        return lockForEdit(owner, id, revision) && attachments.delete(owner, id);
    }
}
