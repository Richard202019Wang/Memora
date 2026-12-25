package com.memora.connector;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The UI, local helper and in-process scheduler all use the same due time. */
@Service
class SyncHistory {
    private final JdbcClient db;
    static final Set<String> BLOCKED = Set.of("login", "disabled", "denied", "missing", "verification",
            "wrong-account", "error");
    private static final List<Integer> RETRY_MINUTES = List.of(5, 15, 60);

    SyncHistory(JdbcClient db) { this.db = db; }

    record Entry(Instant at, String trigger, String outcome, int count, int failed) {}
    record Activity(Instant nextSync, boolean retrying, List<Entry> history) {
        boolean due(Instant now) { return nextSync != null && !nextSync.isAfter(now); }
        String lastOutcome() { return history.isEmpty() ? "" : history.getFirst().outcome; }
    }

    @Transactional
    void record(String owner, String provider, Entry event) {
        db.sql("""
                INSERT INTO sync_history(owner_name,provider,finished_at,trigger_kind,outcome,item_count,failed)
                VALUES(?,?,?,?,?,?,?)
                """).params(owner, provider, event.at.atOffset(ZoneOffset.UTC), event.trigger, event.outcome,
                event.count, event.failed).update();
        db.sql("""
                DELETE FROM sync_history WHERE owner_name=? AND provider=? AND id NOT IN
                (SELECT id FROM sync_history WHERE owner_name=? AND provider=? ORDER BY id DESC LIMIT 10)
                """).params(owner, provider, owner, provider).update();
    }

    void clear(String owner, String provider) {
        db.sql("DELETE FROM sync_history WHERE owner_name=? AND provider=?").params(owner, provider).update();
    }

    List<Entry> recent(String owner, String provider) {
        return db.sql("""
                SELECT finished_at,trigger_kind,outcome,item_count,failed FROM sync_history
                WHERE owner_name=? AND provider=? ORDER BY id DESC LIMIT 10
                """).params(owner, provider).query((r, i) ->
                new Entry(r.getObject(1, OffsetDateTime.class).toInstant(), r.getString(2),
                        r.getString(3), r.getInt(4), r.getInt(5))).list();
    }

    static Activity plan(int minutes, Instant lastSync, String status, List<Entry> events) {
        if (minutes == 0 || BLOCKED.contains(status) || Set.of("queued","syncing","disconnected").contains(status))
            return new Activity(null, false, events);
        boolean retry = false;
        if (!events.isEmpty()) {
            var last = events.getFirst();
            if ("quota".equals(last.outcome))
                return new Activity(last.at.plusSeconds(86400), true, events);
            // Only retry transient failures. Never loop on permission, account or challenge errors.
            if (transientFailure(last.outcome)) {
                lastSync = last.at;
                int attempt = 0;
                for (Entry event : events) {
                    if (!transientFailure(event.outcome) || !"retry".equals(event.trigger)) break;
                    attempt++;
                }
                if (attempt < RETRY_MINUTES.size()) {
                    minutes = Math.min(minutes, RETRY_MINUTES.get(attempt));
                    retry = true;
                }
            }
        }
        return new Activity(lastSync == null ? Instant.EPOCH : lastSync.plusSeconds(minutes * 60L), retry, events);
    }

    private static boolean transientFailure(String status) {
        return "network".equals(status) || "incomplete".equals(status);
    }
}
