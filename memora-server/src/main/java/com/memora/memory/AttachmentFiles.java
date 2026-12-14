package com.memora.memory;

import com.memora.account.Accounts;
import jakarta.servlet.http.HttpServletResponse;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import javax.imageio.ImageIO;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpRange;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/memories/{id}/attachments/{attachmentId}")
class AttachmentFiles {
    private final JdbcClient db;
    private final Accounts accounts;

    AttachmentFiles(JdbcClient db, Accounts accounts) {
        this.db = db;
        this.accounts = accounts;
    }

    @GetMapping("/segments")
    ResponseEntity<List<Memory.Segment>> segments(Authentication auth, @PathVariable long id, @PathVariable long attachmentId) {
        String owner = accounts.requireUsername(auth);
        if (!db.sql("SELECT EXISTS(SELECT 1 FROM memory_attachments WHERE owner_name=? AND memory_id=? AND id=?)")
                .params(owner, id, attachmentId).query(Boolean.class).single()) throw missing();
        var segments = db.sql("""
                SELECT s.ordinal,s.position,s.excerpt FROM attachment_segments s
                JOIN memory_attachments a ON a.id=s.attachment_id
                WHERE a.owner_name=? AND a.memory_id=? AND a.id=? ORDER BY s.ordinal
                """).params(owner, id, attachmentId)
                .query((r, i) -> new Memory.Segment(r.getInt(1), r.getInt(2), r.getString(3))).list();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(segments);
    }

    private record Original(String name, String mime, byte[] digest, long size) {}

    @GetMapping
    void original(Authentication auth, @PathVariable long id, @PathVariable long attachmentId,
                  @RequestHeader(value = "Range", required = false) String range,
                  @RequestParam(defaultValue = "false") boolean download, HttpServletResponse response) throws IOException {
        String owner = accounts.requireUsername(auth);
        var file = db.sql("""
                SELECT a.name,a.mime_type,a.digest,OCTET_LENGTH(o.image_bytes) FROM memory_attachments a
                JOIN image_originals o ON a.owner_name=o.owner_name AND a.digest=o.digest
                WHERE a.owner_name=? AND a.memory_id=? AND a.id=?
                """).params(owner, id, attachmentId)
                .query((r, i) -> new Original(r.getString(1), r.getString(2), r.getBytes(3), r.getLong(4)))
                .optional().orElseThrow(AttachmentFiles::missing);
        long start = 0, end = file.size()-1;
        response.setHeader("Cache-Control", "no-store");
        response.setHeader("Accept-Ranges", "bytes");
        if (range != null) {
            try {
                var ranges = HttpRange.parseRanges(range);
                if (ranges.size() != 1) throw new IllegalArgumentException();
                start = ranges.getFirst().getRangeStart(file.size());
                end = ranges.getFirst().getRangeEnd(file.size());
                if (start < 0 || start>end || end >= file.size()) throw new IllegalArgumentException();
            } catch (IllegalArgumentException ex) {
                response.setStatus(416);
                response.setHeader("Content-Range", "bytes */"+file.size());
                return;
            }
            response.setStatus(206);
            response.setHeader("Content-Range", "bytes "+start+"-"+end+"/"+file.size());
        }
        String mime = file.mime().equals("text/plain") ? "text/plain;charset=UTF-8" : file.mime();
        response.setContentType(mime);
        var disposition = download ? ContentDisposition.attachment() : ContentDisposition.inline();
        response.setHeader("Content-Disposition", disposition.filename(file.name(), StandardCharsets.UTF_8).build().toString());
        response.setContentLengthLong(end-start+1);
        // Stream bounded reads without holding an open DB transaction for the duration of mobile playback.
        for (long offset = start; offset <= end;) {
            int length = (int)Math.min(512*1024, end-offset+1);
            var chunk = db.sql("""
                    SELECT SUBSTRING(o.image_bytes,?,?) FROM image_originals o
                    JOIN memory_attachments a ON a.owner_name=o.owner_name AND a.digest=o.digest
                    WHERE a.owner_name=? AND a.memory_id=? AND a.id=? AND a.digest=?
                    """).params((int)offset+1, length, owner, id, attachmentId, file.digest())
                    .query(byte[].class).optional().orElseThrow(AttachmentFiles::missing);
            if (chunk.length != length) throw new IOException("Original no longer available");
            response.getOutputStream().write(chunk);
            offset += length;
        }
    }

    @GetMapping(value = "/thumbnail", produces = "image/png")
    ResponseEntity<byte[]> thumbnail(Authentication auth, @PathVariable long id, @PathVariable long attachmentId)
            throws IOException {
        String owner = accounts.requireUsername(auth);
        var data = db.sql("""
                SELECT o.image_bytes FROM image_originals o
                JOIN memory_attachments a ON a.owner_name=o.owner_name AND a.digest=o.digest
                WHERE a.owner_name=? AND a.memory_id=? AND a.id=? AND a.kind='image'
                """).params(owner, id, attachmentId).query(byte[].class).optional().orElseThrow(AttachmentFiles::missing);
        try (var input = ImageIO.createImageInputStream(new ByteArrayInputStream(data))) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_CONTENT);
            var reader = readers.next();
            try {
                reader.setInput(input, true, true);
                int step = (Math.max(reader.getWidth(0), reader.getHeight(0))+479)/480;
                var params = reader.getDefaultReadParam();
                params.setSourceSubsampling(step, step, 0, 0);
                var output = new ByteArrayOutputStream();
                ImageIO.write(reader.read(0, params), "png", output);
                return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(output.toByteArray());
            } finally {
                reader.dispose();
            }
        }
    }

    private static ResponseStatusException missing() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND);
    }
}
