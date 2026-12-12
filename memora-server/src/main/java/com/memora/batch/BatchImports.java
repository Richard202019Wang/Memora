package com.memora.batch;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
class BatchImports {
    record Receipt(UUID requestId, int total, int saved, String state) {}

    private static final RowMapper<Receipt> RECEIPT = (r, i) -> new Receipt(
            r.getObject("request_id", UUID.class), r.getInt("total"), r.getInt("saved"), r.getString("state"));
    private static final String SELECT = "SELECT request_id,total,saved,state FROM text_imports WHERE owner_name=?";
    private final JdbcClient db;

    BatchImports(JdbcClient db) { this.db = db; }

    Optional<Receipt> latest(String owner) {
        return db.sql(SELECT + " ORDER BY id DESC LIMIT 1").param(owner).query(RECEIPT).optional();
    }

    Receipt read(String owner, UUID id) {
        return db.sql(SELECT + " AND request_id=?").params(owner, id).query(RECEIPT).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    @Transactional
    Receipt submit(String owner, BatchController.Input input) {
        String hash = fingerprint(input);
        UUID request = input.requestId();
        // Serialize retries and new submissions from the same account, including other devices.
        db.sql("SELECT username FROM accounts WHERE username=? FOR UPDATE").param(owner).query(String.class).single();
        var previous = db.sql("SELECT fingerprint FROM text_imports WHERE owner_name=? AND request_id=?")
                .params(owner, request).query(String.class).optional();
        if (previous.isPresent()) {
            if (!hash.equals(previous.get())) throw new ResponseStatusException(HttpStatus.CONFLICT);
            return read(owner, request);
        }
        if (latest(owner).filter(r -> r.state().equals("pending") || r.state().equals("paused")).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
        var key = new GeneratedKeyHolder();
        db.sql("INSERT INTO text_imports(owner_name,request_id,fingerprint,total) VALUES (?,?,?,?)")
                .params(owner, request, hash, input.notes().size()).update(key, "id");
        long batch = key.getKey().longValue();
        int ordinal = 0;
        for (var note : input.notes()) {
            db.sql("INSERT INTO text_import_items(import_id,ordinal,title,content) VALUES (?,?,?,?)")
                    .params(batch, ordinal++, note.title(), note.content()).update();
        }
        return read(owner, request);
    }

    // Null bytes cannot appear in PostgreSQL text, making these field boundaries unambiguous.
    private String fingerprint(BatchController.Input input) {
        try {
            var digest = MessageDigest.getInstance("SHA-256");
            for (var note : input.notes()) {
                for (var field : new String[]{note.title(), note.content()}) {
                    if (field.isBlank() || field.indexOf(0) >= 0) {
                        throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
                    }
                    digest.update(field.getBytes(StandardCharsets.UTF_8));
                    digest.update((byte) 0);
                }
            }
            return HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    @Transactional
    Receipt retry(String owner, UUID id) {
        db.sql("""
                UPDATE text_imports SET state='pending',attempts=0,next_due=CURRENT_TIMESTAMP
                WHERE owner_name=? AND request_id=? AND state='paused'
                """).params(owner, id).update();
        return read(owner, id);
    }

    @Transactional
    Receipt stop(String owner, UUID id) {
        // An in-flight save either commits first or observes a stopped import. Keep earlier notes.
        db.sql("""
                UPDATE text_imports SET state='stopped'
                WHERE owner_name=? AND request_id=? AND state IN ('pending','paused')
                """).params(owner, id).update();
        db.sql("""
                DELETE FROM text_import_items WHERE import_id IN
                    (SELECT id FROM text_imports WHERE owner_name=? AND request_id=? AND state='stopped')
                """).params(owner, id).update();
        return read(owner, id);
    }
}
