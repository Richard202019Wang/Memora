package com.memora.memory;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.server.ResponseStatusException;

// All changes to references run inside the note transaction with the owner's account locked first.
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
                SELECT COALESCE(SUM(OCTET_LENGTH(image_bytes)), 0), COUNT(*)
                FROM image_originals WHERE owner_name=?
                """).param(owner).query((rs, i) -> new MemoryService.ImageUsage(rs.getLong(1), rs.getLong(2), quota)).single();
    }

    byte[] store(String owner, byte[] bytes, byte[] previous) {
        byte[] digest;
        try {
            digest = MessageDigest.getInstance("SHA-256").digest(bytes);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
        if (Arrays.equals(previous, digest)) return digest;
        if (db.sql("SELECT COUNT(*) FROM image_originals WHERE owner_name=? AND digest=?")
                .params(owner, digest).query(Integer.class).single() > 0) return digest;
        if (quota > 0) {
            // Replacing a shared original keeps its bytes charged until its last reference disappears.
            long freed = previous == null ? 0 : db.sql("""
                    SELECT OCTET_LENGTH(image_bytes) FROM image_originals
                    WHERE owner_name=? AND digest=? AND
                    (SELECT COUNT(*) FROM memories WHERE owner_name=? AND image_digest=?)=1
                    """).params(owner, previous, owner, previous).query(Long.class).optional().orElse(0L);
            long growth = bytes.length - freed;
            if (growth > 0 && usage(owner).usedBytes() > quota - growth) {
                throw new ResponseStatusException(HttpStatus.INSUFFICIENT_STORAGE, "Image quota exceeded");
            }
        }
        db.sql("INSERT INTO image_originals(owner_name,digest,image_bytes) VALUES (?,?,?)")
                .params(owner, digest, bytes).update();
        return digest;
    }

    void release(String owner, byte[] old) {
        if (old == null) return;
        db.sql("""
                DELETE FROM image_originals WHERE owner_name=? AND digest=?
                AND NOT EXISTS (SELECT 1 FROM memories WHERE owner_name=? AND image_digest=?)
                """).params(owner, old, owner, old).update();
    }
}
