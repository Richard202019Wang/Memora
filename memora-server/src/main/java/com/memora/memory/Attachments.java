package com.memora.memory;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.web.server.ResponseStatusException;

/** Metadata is loaded by page. Only the selected original ever needs to travel to the client. */
final class Attachments {
    static final int MAX_FILES = 24;
    static final int MAX_PHOTOS = 20;
    static final long MAX_BYTES = 150L * 1024 * 1024;

    private final JdbcClient db;
    private final ImageStore blobs;

    Attachments(JdbcClient db, ImageStore blobs) {
        this.db = db;
        this.blobs = blobs;
    }

    record Upload(String kind, String name, String type, byte[] bytes, String url, String language, String ocr) {}
    record Slot(Long id, boolean cover, Supplier<Upload> file) {}
    private record Existing(long id, String kind, byte[] digest, boolean cover) {}

    private List<Existing> current(String owner, long id) {
        return db.sql("""
                SELECT id,kind,digest,is_cover FROM memory_attachments
                WHERE owner_name=? AND memory_id=? ORDER BY ordinal
                """).params(owner, id).query((r, i) -> new Existing(r.getLong(1), r.getString(2),
                        r.getBytes(3), r.getBoolean(4))).list();
    }

    List<Memory> include(String owner, List<Memory> notes, boolean full) {
        if (notes.isEmpty()) return notes;
        var groups = new HashMap<Long, List<Memory.Attachment>>();
        var sql = """
                SELECT a.memory_id,a.id,a.kind,a.name,a.mime_type,COALESCE(OCTET_LENGTH(o.image_bytes),0),
                    a.is_cover,a.analysis_status,%s,a.photo_description,a.alternate_language,
                    a.alternate_description,a.source_url
                FROM memory_attachments a LEFT JOIN image_originals o
                  ON a.owner_name=o.owner_name AND a.digest=o.digest
                WHERE a.owner_name=:owner AND a.memory_id IN (:ids) ORDER BY a.memory_id, a.ordinal
                """.formatted(full ? "a.ocr_text" : "''");
        db.sql(sql).param("owner", owner).param("ids", notes.stream().map(Memory::id).toList())
                .query(r -> {
                    groups.computeIfAbsent(r.getLong(1), key -> new ArrayList<>())
                            .add(new Memory.Attachment(r.getLong(2), r.getString(3), r.getString(4),
                                    r.getString(5), r.getLong(6), r.getBoolean(7), r.getString(8),
                                    r.getString(9), r.getString(10), r.getString(11), r.getString(12), r.getString(13)));
                });
        return notes.stream().map(note -> note.withAttachments(groups.getOrDefault(note.id(), List.of()))).toList();
    }

    static Upload photo(String baseName, LocalOcr.Image photo) {
        String extension = switch (photo.type()) {
            case "image/webp" -> ".webp";
            case "image/png" -> ".png";
            case "image/jpeg" -> ".jpg";
            default -> throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        };
        return new Upload("image", baseName + extension, photo.type(), photo.bytes(), "", photo.language(), photo.text());
    }

    // Single-photo clients replace only the cover, preserving all other attachments.
    void replaceCover(String owner, long id, LocalOcr.Image photo) {
        var incoming = new Slot(null, true, () -> photo("photo", photo));
        var slots = new ArrayList<Slot>();
        for (var item : current(owner, id)) {
            slots.add(item.cover() ? incoming : new Slot(item.id(), false, null));
        }
        if (!slots.contains(incoming)) slots.addFirst(incoming);
        replace(owner, id, slots);
    }

    void replace(String owner, long id, List<Slot> slots) {
        if (slots.size() > MAX_FILES) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
        long before = blobs.usage(owner).usedBytes();
        Map<Long, Existing> old = current(owner, id).stream().collect(Collectors.toMap(Existing::id, v -> v));
        // Free all ordinals before swapping positions. Each change lives inside the locked note transaction.
        db.sql("UPDATE memory_attachments SET ordinal=ordinal+100,is_cover=FALSE WHERE owner_name=? AND memory_id=?")
                .params(owner, id).update();
        Long cover = null;
        var photos = new ArrayList<Long>();
        for (int i = 0; i<slots.size(); i++) {
            var item = slots.get(i);
            String kind;
            long key;
            if (item.id() != null) {
                var known = old.remove(item.id());
                if (known == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown attachment");
                key = known.id();
                kind = known.kind();
                db.sql("UPDATE memory_attachments SET ordinal=? WHERE owner_name=? AND memory_id=? AND id=?")
                        .params(i, owner, id, key).update();
            } else {
                // Validate and persist one bounded upload at a time, even for a full gallery.
                var upload = item.file().get();
                kind = upload.kind();
                key = add(owner, id, i, upload);
            }
            if ("image".equals(kind)) photos.add(key);
            if (item.cover()) {
                if (!"image".equals(kind) || cover != null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
                cover = key;
            }
        }
        if (photos.size() > MAX_PHOTOS) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
        if (!photos.isEmpty()) {
            db.sql("UPDATE memory_attachments SET is_cover=TRUE WHERE id=?")
                    .param(cover == null ? photos.getFirst() : cover).update();
        }
        for (var removed : old.values()) {
            db.sql("DELETE FROM memory_attachments WHERE id=? AND owner_name=? AND memory_id=?")
                    .params(removed.id(), owner, id).update();
        }
        enforceSize(db, id);
        refresh(db, id);
        for (var removed : old.values()) blobs.release(owner, removed.digest());
        blobs.check(owner, before);
    }

    // Account usage counts distinct originals. The per-note limit also covers
    // retained files, so repeated edits cannot bypass the upload limit.
    static void enforceSize(JdbcClient db, long memory) {
        long size = db.sql("""
                SELECT COALESCE(SUM(OCTET_LENGTH(o.image_bytes)),0)
                FROM memory_attachments a JOIN image_originals o ON a.owner_name=o.owner_name AND a.digest=o.digest
                WHERE a.memory_id=?
                """).param(memory).query(Long.class).single();
        if (size > MAX_BYTES) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
    }

    private long add(String owner, long memory, int ordinal, Upload upload) {
        byte[] digest = upload.bytes() == null ? null : blobs.store(owner, upload.bytes());
        var key = new GeneratedKeyHolder();
        db.sql("""
                INSERT INTO memory_attachments(owner_name,memory_id,ordinal,kind,name,mime_type,
                    digest,source_url,analysis_language,analysis_status,ocr_text)
                VALUES (?,?,?,?,?,?,?,?,?,?,?)
                """).params(owner, memory, ordinal, upload.kind(), upload.name(), upload.type(), digest, upload.url(),
                        upload.language() == null ? "" : upload.language(), upload.language() == null ? "ready" : "pending",
                        upload.ocr()).update(key, "id");
        long attachment = key.getKey().longValue();
        if (!upload.ocr().isBlank()) {
            db.sql("INSERT INTO attachment_segments VALUES (?,0,1,?)").params(attachment, upload.ocr()).update();
        }
        return attachment;
    }

    private record Projection(String kind, String status, String title, String translatedTitle,
                              String type, byte[] digest, String ocr, String description,
                              String alternateLanguage, String alternateDescription, boolean cover, String fallbackTitle) {}

    // Old clients retain a working cover and task status. Never concatenate the entire archive into a note.
    static void refresh(JdbcClient db, long memory) {
        var rows = db.sql("""
                SELECT kind,analysis_status,generated_title,alternate_title,mime_type,digest,
                    ocr_text,photo_description,alternate_language,alternate_description,is_cover,
                    CASE WHEN kind<>'image' THEN name WHEN analysis_language='zh' THEN '照片' ELSE 'Photo' END
                FROM memory_attachments WHERE memory_id=? ORDER BY ordinal
                """).param(memory).query((r, i) -> new Projection(r.getString(1), r.getString(2),
                        r.getString(3), r.getString(4), r.getString(5), r.getBytes(6), r.getString(7),
                        r.getString(8), r.getString(9), r.getString(10), r.getBoolean(11), r.getString(12))).list();
        var cover = rows.stream().filter(Projection::cover).findFirst().orElse(null);
        String status = rows.stream().anyMatch(a -> "pending".equals(a.status())) ? "pending" :
                rows.stream().anyMatch(a -> "failed".equals(a.status())) ? "failed" : "ready";
        String title = combine(rows, false);
        // The previous caption may belong to an attachment that has just been removed.
        if (title.isBlank()) title = rows.stream().map(Projection::fallbackTitle)
                .filter(name -> !name.isBlank()).findFirst().orElse("Note");
        String translated = cover == null ? "" : combine(rows, true);
        boolean audio = rows.stream().anyMatch(a -> a.kind().equals("audio"));
        db.sql("""
                UPDATE memories SET image_type=?,image_digest=?,ocr_text=?,photo_description=?,
                    alternate_language=?,alternate_description=?,analysis_status=?,
                    voice=(voice_transcript OR ?),
                    title=CASE WHEN auto_title THEN ? ELSE title END,
                    alternate_title=CASE WHEN auto_title THEN ? ELSE '' END,
                    content_revision=content_revision+1
                WHERE id=?
                """).params(cover == null ? null : cover.type(), cover == null ? null : cover.digest(),
                        cover == null ? "" : cover.ocr(), cover == null ? "" : cover.description(),
                        cover == null ? "" : cover.alternateLanguage(), cover == null ? "" : cover.alternateDescription(),
                        status, audio, title, translated, memory).update();
    }

    private static String combine(List<Projection> rows, boolean translated) {
        var titles = new java.util.LinkedHashSet<String>();
        for (var row : rows) {
            String value = translated ? row.translatedTitle() : row.title();
            if (!value.isBlank()) titles.add(value);
        }
        String joined = titles.stream().limit(2).collect(Collectors.joining(" · "));
        String suffix = titles.size() > 2 ? " +" + (titles.size()-2) : "";
        int max = 120 - suffix.length();
        if (joined.length() > max) joined = joined.substring(0, Character.isHighSurrogate(joined.charAt(max-1)) ? max-1 : max);
        return joined + suffix;
    }

    boolean delete(String owner, long id) {
        var rows = current(owner, id);
        int count = db.sql("DELETE FROM memories WHERE owner_name=? AND id=?").params(owner, id).update();
        for (var removed : rows) blobs.release(owner, removed.digest());
        return count == 1;
    }
}
