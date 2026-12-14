package com.memora.memory;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.server.ResponseStatusException;

// All file types share the V17 byte store. Lock the account before changing
// references so concurrent imports cannot race the final quota check.
final class ImageStore {
    private final JdbcClient db;
    private final long quota;

    ImageStore(JdbcClient db, long quota) {
        this.db = db;
        this.quota = quota;
    }

    void lock(String owner) {
        db.sql("SELECT username FROM accounts WHERE username=? FOR UPDATE").param(owner).query(String.class).single();
    }

    MemoryService.ImageUsage usage(String owner) {
        return db.sql("""
                SELECT COALESCE(SUM(OCTET_LENGTH(o.image_bytes)), 0), COUNT(*),
                    COUNT(CASE WHEN EXISTS (SELECT 1 FROM memory_attachments a
                        WHERE a.owner_name=o.owner_name AND a.digest=o.digest AND a.kind='image') THEN 1 END)
                FROM image_originals o WHERE o.owner_name=?
                """).param(owner).query((rs, i) ->
                    new MemoryService.ImageUsage(rs.getLong(1), rs.getLong(3), quota, rs.getLong(2))).single();
    }

    byte[] store(String owner, byte[] bytes) {
        byte[] digest;
        try {
            digest = MessageDigest.getInstance("SHA-256").digest(bytes);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
        if (!db.sql("SELECT EXISTS(SELECT 1 FROM image_originals WHERE owner_name=? AND digest=?)")
                .params(owner, digest).query(Boolean.class).single()) {
            db.sql("INSERT INTO image_originals(owner_name,digest,image_bytes) VALUES (?,?,?)")
                    .params(owner, digest, bytes).update();
        }
        return digest;
    }

    // Check net growth after linking new files and releasing the old ones.
    // A lowered quota must still permit deletions and space-neutral edits.
    void check(String owner, long before) {
        if (quota > 0 && usage(owner).usedBytes() > Math.max(quota, before)) {
            throw new ResponseStatusException(HttpStatus.INSUFFICIENT_STORAGE, "Attachment quota exceeded");
        }
    }

    void release(String owner, byte[] old) {
        if (old == null) return;
        db.sql("""
                DELETE FROM image_originals WHERE owner_name=? AND digest=?
                AND NOT EXISTS (SELECT 1 FROM memory_attachments WHERE owner_name=? AND digest=?)
                """).params(owner, old, owner, old).update();
    }
}
