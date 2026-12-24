package com.memora.memory;

import com.memora.account.Accounts;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
public class OrganizationController {
    private final Accounts accounts;
    private final JdbcClient db;
    private final String model;
    private final boolean indexing;

    public OrganizationController(Accounts accounts, JdbcClient db,
            @Value("${spring.ai.ollama.embedding.model:qwen3-embedding:0.6b}") String model,
            @Value("${memora.search.background-index:true}") boolean indexing) {
        this.accounts = accounts;
        this.db = db;
        this.model = model;
        this.indexing = indexing;
    }

    public record Purpose(@NotNull String value, @NotNull @PositiveOrZero Long version,
                          @NotNull @PositiveOrZero Long revision) {}
    public record Related(long id, String title, String alternateLanguage, String alternateTitle) {}
    public record Reminder(long id, long memoryId, String title, String alternateLanguage, String alternateTitle,
                           Instant dueAt, boolean enabled, long revision, String evidence) {}
    public record Schedule(@NotNull Instant dueAt) {}
    public record Change(@NotNull @PositiveOrZero Long revision, @NotNull Boolean enabled, Instant dueAt) {}

    private static ResponseStatusException error(HttpStatus code) {
        return new ResponseStatusException(code);
    }

    @GetMapping("/purposes")
    public List<String> custom(Authentication auth) {
        return db.sql("""
                SELECT DISTINCT COALESCE(chosen_purpose, suggested_purpose) AS label FROM memories
                WHERE owner_name=? AND (chosen_purpose LIKE 'custom:%' OR (chosen_purpose IS NULL AND
                    content_revision=organized_revision AND suggested_purpose LIKE 'custom:%')) ORDER BY label
                """).param(accounts.requireUsername(auth)).query(String.class).list();
    }

    @PutMapping("/memories/{id}/purpose")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void choose(Authentication auth, @PathVariable long id, @Valid @RequestBody Purpose request) {
        var value = request.value();
        if (!List.of("auto", "plan", "order", "reference", "idea", "other").contains(value)
                && !(value.startsWith("custom:") && value.length() <= 39 && !value.substring(7).isBlank()
                && value.substring(7).equals(value.substring(7).strip()) && !value.matches("(?s).*\\p{C}.*"))) {
            throw error(HttpStatus.BAD_REQUEST);
        }
        var owner = accounts.requireUsername(auth);
        int count = db.sql("""
                UPDATE memories SET chosen_purpose=NULLIF(?, 'auto'), purpose_revision=purpose_revision+1,
                    organized_revision=CASE WHEN ?='auto' THEN -1 ELSE organized_revision END,
                    organize_after=CURRENT_TIMESTAMP
                WHERE owner_name=? AND id=? AND purpose_revision=? AND content_revision=?
                """).params(value, value, owner, id, request.version(), request.revision()).update();
        if (count == 0) {
            requireNote(owner, id);
            throw error(HttpStatus.CONFLICT);
        }
    }

    private void requireNote(String owner, long id) {
        if (db.sql("SELECT id FROM memories WHERE owner_name=? AND id=?")
                .params(owner, id).query(Long.class).optional().isEmpty()) throw error(HttpStatus.NOT_FOUND);
    }

    @GetMapping("/memories/{id}/related")
    public List<Related> related(Authentication auth, @PathVariable long id) {
        String owner = accounts.requireUsername(auth);
        requireNote(owner, id);
        if (!indexing) return List.of();
        // A document gets one score regardless of how many pages it contains.
        return db.sql("""
                WITH anchor AS (
                    SELECT avg(c.embedding) AS v, max(m.title) AS title FROM note_chunks c JOIN memories m ON m.id=c.memory_id
                    WHERE m.owner_name=:owner AND m.id=:id AND c.model=:model
                ), neighbors AS (
                    SELECT m.id, m.title, m.alternate_language, m.alternate_title,
                        avg(c.embedding) <=> (SELECT v FROM anchor) AS distance
                    FROM memories m JOIN note_chunks c ON c.memory_id=m.id
                    WHERE m.owner_name=:owner AND m.id<>:id AND c.model=:model
                    GROUP BY m.id
                )
                SELECT id,title,alternate_language,alternate_title FROM neighbors
                WHERE distance <= 0.42 OR (distance <= 0.54 AND (EXISTS (
                    SELECT 1 FROM unnest(tsvector_to_array(to_tsvector('english', (SELECT title FROM anchor)))) term
                    WHERE length(term)>=4 AND term ~ '[[:alpha:]]'
                      AND term=ANY(tsvector_to_array(to_tsvector('english',neighbors.title))))
                    OR EXISTS (
                        SELECT 1 FROM generate_series(1, length((SELECT title FROM anchor))-1) n
                        WHERE substring((SELECT title FROM anchor),n,2) ~ '^[㐀-鿿]{2}$'
                        AND strpos(neighbors.title,substring((SELECT title FROM anchor),n,2))>0)))
                ORDER BY distance,id DESC LIMIT 4
                """).param("owner", owner).param("id", id).param("model", model)
                .query((r,i) -> new Related(r.getLong(1),r.getString(2),r.getString(3),r.getString(4))).list();
    }

    private static final String REMINDERS = """
            SELECT r.id,r.memory_id,m.title,m.alternate_language,m.alternate_title,
                   r.due_at,r.enabled,r.revision,r.evidence
            FROM note_reminders r JOIN memories m ON m.id=r.memory_id AND m.owner_name=r.owner_name
            WHERE r.owner_name=? AND (r.source_revision IS NULL OR r.source_revision=m.content_revision)
            """;

    @GetMapping("/reminders")
    public List<Reminder> reminders(Authentication auth, @RequestParam(required=false) Long memoryId,
            @RequestParam(defaultValue="false") boolean includeOff) {
        String owner = accounts.requireUsername(auth);
        var sql = REMINDERS + (memoryId != null ? " AND r.memory_id=?" : includeOff ? "" : " AND r.enabled")
                + " ORDER BY r.enabled DESC, CASE WHEN r.due_at<=CURRENT_TIMESTAMP THEN r.due_at END DESC NULLS LAST,"
                + " r.due_at,r.id LIMIT 100";
        var query = db.sql(sql).param(owner);
        if (memoryId != null) query = query.param(memoryId);
        return query.query((r,i) -> new Reminder(r.getLong(1),r.getLong(2),r.getString(3),r.getString(4),
                r.getString(5),r.getTimestamp(6).toInstant(),r.getBoolean(7),r.getLong(8),r.getString(9))).list();
    }

    private static OffsetDateTime future(Instant time) {
        if (!time.isAfter(Instant.now()) || time.isAfter(Instant.parse("9999-12-31T23:59:59Z")))
            throw error(HttpStatus.BAD_REQUEST);
        return time.atOffset(ZoneOffset.UTC);
    }

    @PostMapping("/memories/{id}/reminders")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public void add(Authentication auth, @PathVariable long id, @Valid @RequestBody Schedule request) {
        String owner = accounts.requireUsername(auth);
        if (db.sql("SELECT id FROM memories WHERE owner_name=? AND id=? FOR UPDATE")
                .params(owner,id).query(Long.class).optional().isEmpty()) throw error(HttpStatus.NOT_FOUND);
        if (db.sql("SELECT count(*) FROM note_reminders WHERE owner_name=? AND memory_id=? AND event_at IS NULL")
                .params(owner,id).query(Long.class).single() >= 20) throw error(HttpStatus.CONFLICT);
        db.sql("INSERT INTO note_reminders (owner_name,memory_id,due_at) VALUES (?,?,?)")
                .params(owner,id,future(request.dueAt())).update();
    }

    @PutMapping("/reminders/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void change(Authentication auth, @PathVariable long id, @Valid @RequestBody Change request) {
        var due = request.dueAt();
        String owner = accounts.requireUsername(auth);
        var update = db.sql("UPDATE note_reminders SET enabled=?, revision=revision+1"
                + (due == null ? "" : ", due_at=?") + " " + """
                WHERE id=? AND owner_name=? AND revision=? AND (source_revision IS NULL OR EXISTS
                     (SELECT 1 FROM memories m WHERE m.id=note_reminders.memory_id
                        AND m.content_revision=note_reminders.source_revision))
                """).param(request.enabled());
        if (due != null) update = update.param(future(due));
        if (update.params(id,owner,request.revision()).update() == 0) {
            if (db.sql("SELECT id FROM note_reminders WHERE id=? AND owner_name=?")
                    .params(id,owner).query(Long.class).optional().isEmpty()) throw error(HttpStatus.NOT_FOUND);
            throw error(HttpStatus.CONFLICT);
        }
    }

    @DeleteMapping("/reminders/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(Authentication auth, @PathVariable long id, @RequestParam long revision) {
        if (db.sql("DELETE FROM note_reminders WHERE id=? AND owner_name=? AND revision=? AND event_at IS NULL")
                .params(id, accounts.requireUsername(auth), revision).update() == 0) throw error(HttpStatus.NOT_FOUND);
    }
}
