package com.memora.memory;

import java.util.List;
import java.util.Optional;

import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class MemoryService {
    private static final RowMapper<Memory> ROW = (row, index) -> new Memory(
            row.getLong("id"), row.getString("title"), row.getString("content"),
            row.getTimestamp("created_at").toInstant());

    private final JdbcClient db;

    public MemoryService(JdbcClient db) {
        this.db = db;
    }

    @Transactional
    public Memory create(String owner, CreateMemoryRequest request) {
        var key = new GeneratedKeyHolder();
        db.sql("INSERT INTO memories (owner_name, title, content) VALUES (?, ?, ?)")
                .params(owner, request.title().strip(), request.content().strip())
                .update(key, "id");
        return find(owner, key.getKey().longValue()).orElseThrow();
    }

    public List<Memory> recent(String owner) {
        return db.sql("SELECT * FROM memories WHERE owner_name = ? ORDER BY id DESC LIMIT 20")
                .param(owner).query(ROW).list();
    }

    public Optional<Memory> find(String owner, long id) {
        return db.sql("SELECT * FROM memories WHERE owner_name = ? AND id = ?")
                .params(owner, id).query(ROW).optional();
    }

    @Transactional
    public Optional<Memory> update(String owner, long id, CreateMemoryRequest input) {
        int count = db.sql("UPDATE memories SET title = ?, content = ? WHERE owner_name = ? AND id = ?")
                .params(input.title().strip(), input.content().strip(), owner, id).update();
        return count == 0 ? Optional.empty() : find(owner, id);
    }

    public boolean delete(String owner, long id) {
        return db.sql("DELETE FROM memories WHERE owner_name = ? AND id = ?")
                .params(owner, id).update() == 1;
    }
}
