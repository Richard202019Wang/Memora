package com.memora.connector;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
class Connections {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Set<String> PAUSED = Set.of("verification", "login", "wrong-account", "error");
    private final JdbcClient db;
    private final SyncHistory history;
    private final List<SourceProvider> providers;

    Connections(JdbcClient db, List<SourceProvider> providers, SyncHistory history) {
        this.db = db;
        this.history = history;
        this.providers = List.copyOf(providers);
    }

    SourceProvider provider(String id) {
        return providers.stream().filter(p -> p.id().equals(id)).findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    record View(String provider, String name, boolean connected, int intervalMinutes, String status, long imported,
                long images, Integer expected, int scanned, int failed, Instant lastSync, Instant lastSeen, SyncHistory.Activity activity) {}
    record Pairing(String code, Instant expiresAt) {}
    record Credentials(String provider, String owner, String token) {}
    record Work(String run, boolean full, boolean interactive, String account) {}
    record Link(String owner, String provider, String account, String state, int minutes, String run,
                Instant seen, Instant synced, Instant full, Integer expected, int scanned, int failed, boolean partial, String kind) {
        boolean expired() { return seen == null || seen.isBefore(Instant.now().minusSeconds(300)); }
    }

    private static Instant instant(ResultSet row, String field) throws SQLException {
        var date = row.getObject(field, OffsetDateTime.class);
        return date == null ? null : date.toInstant();
    }

    private static Link link(ResultSet r, int n) throws SQLException {
        return new Link(r.getString("owner_name"), r.getString("provider"), r.getString("account_key"),
                r.getString("state"), r.getInt("interval_minutes"), r.getString("active_run"),
                instant(r, "last_seen"), instant(r, "last_sync"), instant(r, "last_full"),
                r.getObject("expected", Integer.class), r.getInt("scanned"), r.getInt("failed"), r.getBoolean("partial_inventory"), r.getString("run_kind"));
    }

    private SyncHistory.Activity activity(Link l) {
        return SyncHistory.plan(l.minutes, l.synced, l.state, history.recent(l.owner, l.provider));
    }

    List<View> views(String owner) {
        return providers.stream().map(p -> {
            var link = db.sql("SELECT * FROM source_connections WHERE owner_name=? AND provider=?")
                    .params(owner, p.id()).query(Connections::link).optional().orElse(null);
            if (link == null) return new View(p.id(), p.name(), false, 0, "disconnected", 0, 0, null, 0, 0, null, null, null);
            var counts = db.sql("""
                    SELECT COUNT(DISTINCT m.id),COUNT(a.id) FROM memories m
                    LEFT JOIN memory_attachments a ON a.memory_id=m.id AND a.owner_name=m.owner_name AND a.kind='image'
                    WHERE m.owner_name=? AND m.source_provider=?
                    """).params(owner, p.id()).query((r,i) -> new long[]{r.getLong(1), r.getLong(2)}).single();
            return new View(p.id(), p.name(), !link.state.equals("disconnected"), link.minutes, link.state,
                    counts[0], counts[1], link.expected, link.scanned, link.failed, link.synced, link.seen, activity(link));
        }).toList();
    }

    private static String random(int length) {
        byte[] bytes = new byte[length];
        RANDOM.nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }

    private static String hash(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    @Transactional
    Pairing pair(String owner, String id) {
        provider(id);
        // Use the same lock order as ingestion. A new connection has no active worker.
        if (db.sql("SELECT 1 FROM source_connections WHERE owner_name=? AND provider=? FOR UPDATE")
                .params(owner, id).query(Integer.class).optional().isEmpty()) {
            db.sql("SELECT username FROM accounts WHERE username=? FOR UPDATE").param(owner).query(String.class).single();
        }
        var code = random(16);
        var until = OffsetDateTime.now().plusMinutes(10);
        int changed = db.sql("""
                UPDATE source_connections SET pairing_hash=?,pairing_until=? WHERE owner_name=? AND provider=?
                """).params(hash(code), until, owner, id).update();
        if (changed == 0) db.sql("""
                INSERT INTO source_connections(owner_name,provider,pairing_hash,pairing_until) VALUES (?,?,?,?)
                """).params(owner, id, hash(code), until).update();
        return new Pairing(code, until.toInstant());
    }

    @Transactional
    Credentials exchange(String code) {
        var link = db.sql("""
                SELECT * FROM source_connections WHERE pairing_hash=? AND pairing_until>CURRENT_TIMESTAMP FOR UPDATE
                """).param(hash(code)).query(Connections::link).optional().orElseThrow(Connections::unauthorized);
        String token = random(32);
        db.sql("""
                UPDATE source_connections SET pairing_hash=NULL,pairing_until=NULL,token_hash=?,state='queued',
                active_run=NULL,last_seen=NULL WHERE owner_name=? AND provider=?
                """).params(hash(token), link.owner, link.provider).update();
        history.clear(link.owner, link.provider);
        return new Credentials(link.provider, link.owner, token);
    }

    @Transactional
    void disconnect(String owner, String id) {
        provider(id);
        db.sql("""
                UPDATE source_connections SET token_hash=NULL,pairing_hash=NULL,pairing_until=NULL,account_key=NULL,
                interval_minutes=0,state='disconnected',active_run=NULL,last_seen=NULL,
                last_sync=NULL,last_full=NULL,expected=NULL,scanned=0,failed=0,partial_inventory=FALSE
                WHERE owner_name=? AND provider=?
                """).params(owner, id).update();
        history.clear(owner, id);
    }

    void settings(String owner, String id, Integer minutes) {
        if (minutes == null || (minutes != 0 && !provider(id).scheduled()) || !Set.of(0,30,60,360,1440).contains(minutes)) throw badInput();
        if (db.sql("""
                UPDATE source_connections SET interval_minutes=? WHERE owner_name=? AND provider=? AND token_hash IS NOT NULL
                """).params(minutes, owner, id).update() != 1) throw conflict();
    }

    void queue(String owner, String id) {
        if (db.sql("""
                UPDATE source_connections SET state='queued',active_run=NULL WHERE owner_name=? AND provider=?
                AND token_hash IS NOT NULL AND (active_run IS NULL OR last_seen<?)
                """).params(owner, id, OffsetDateTime.now().minusMinutes(5)).update() != 1) throw conflict();
    }

    private Link lock(String token) {
        return db.sql("SELECT * FROM source_connections WHERE token_hash=? FOR UPDATE")
                .param(hash(token)).query(Connections::link).optional().orElseThrow(Connections::unauthorized);
    }

    @Transactional
    Work poll(String token) {
        Link l = lock(token);
        // A second helper must not extend another process's lease.
        if (l.run != null && !l.expired()) return null;
        boolean manual = "queued".equals(l.state);
        Instant now = Instant.now();
        var plan = activity(l);
        if (!manual && !plan.due(now) && l.run == null) {
            touch(l);
            return null;
        }
        if (l.run != null) history.record(l.owner, l.provider,
                new SyncHistory.Entry(now, l.kind, "interrupted", 0, 0));
        String kind = manual ? "manual" : l.run != null || plan.retrying() ? "retry" : "automatic";
        boolean full = manual || l.run != null || l.full == null || l.failed > 0
                || l.full.isBefore(now.minus(1, ChronoUnit.DAYS));
        String run = UUID.randomUUID().toString();
        db.sql("""
                UPDATE source_connections SET state='syncing',active_run=?,run_kind=?,last_seen=CURRENT_TIMESTAMP
                WHERE owner_name=? AND provider=?
                """).params(run, kind, l.owner, l.provider).update();
        return new Work(run, full, manual, l.account);
    }

    private void touch(Link l) {
        db.sql("UPDATE source_connections SET last_seen=CURRENT_TIMESTAMP WHERE owner_name=? AND provider=?")
                .params(l.owner, l.provider).update();
    }

    @Transactional
    public Link requireRun(String token, String run) {
        Link l = lock(token);
        if (run == null || !run.equals(l.run) || l.expired()) throw conflict();
        touch(l);
        return l;
    }

    @Transactional
    List<String> known(String token, String run, String account) {
        Link l = requireRun(token, run);
        if (account == null || !account.matches("[a-f0-9]{64}")) throw badInput();
        if (l.account != null && !account.equals(l.account)) throw conflict();
        db.sql("UPDATE source_connections SET account_key=? WHERE owner_name=? AND provider=?")
                .params(account, l.owner, l.provider).update();
        return db.sql("SELECT item_key FROM source_receipts WHERE owner_name=? AND provider=? AND account_key=?")
                .params(l.owner, l.provider, account).query(String.class).list();
    }

    record Result(String run, boolean full, String status, Integer expected, int scanned, int failed) {}

    private static OffsetDateTime timestamp(Instant value) {
        return value == null ? null : value.atOffset(java.time.ZoneOffset.UTC);
    }

    @Transactional
    void finish(String token, Result result) {
        Link l = requireRun(token, result.run);
        if (result.status == null || result.scanned < 0 || result.failed < 0 || (result.expected != null && result.expected < 0)
                || !(PAUSED.contains(result.status) || Set.of("complete","partial","network").contains(result.status))) {
            throw badInput();
        }
        boolean paused = PAUSED.contains(result.status) || "network".equals(result.status);
        boolean inventory = !paused && result.full;
        Integer expected = inventory ? result.expected : l.expected;
        int scanned = inventory ? result.scanned : l.scanned;
        String state = result.status;
        if (!paused && (result.failed > 0 || (expected != null && scanned != expected)
                || (!inventory && (l.full == null || l.partial)))) state = "partial";
        var now = Instant.now();
        db.sql("""
                UPDATE source_connections SET state=?,active_run=NULL,expected=?,scanned=?,failed=?,last_sync=?,last_full=?,partial_inventory=?
                WHERE owner_name=? AND provider=?
                """).params(state, expected, scanned, result.failed, timestamp(paused ? l.synced : now),
                timestamp(inventory ? now : l.full), inventory ? state.equals("partial") : l.partial, l.owner, l.provider).update();
        history.record(l.owner, l.provider, new SyncHistory.Entry(now, l.kind, state, result.scanned, result.failed));
    }

    static ResponseStatusException unauthorized() { return new ResponseStatusException(HttpStatus.UNAUTHORIZED); }
    static ResponseStatusException badInput() { return new ResponseStatusException(HttpStatus.BAD_REQUEST); }
    static ResponseStatusException conflict() { return new ResponseStatusException(HttpStatus.CONFLICT); }
}
