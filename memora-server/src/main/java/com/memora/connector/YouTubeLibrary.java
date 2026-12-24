package com.memora.connector;

import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.encrypt.Encryptors;
import org.springframework.stereotype.Service;

/** Keep provider metadata out of permanent notes, backups, model prompts and embeddings. */
@Service
class YouTubeLibrary {
    private final JdbcClient db;
    private final YouTubeApi api;
    private final SyncHistory history;
    private final Path directory;
    private final ExecutorService worker = Executors.newFixedThreadPool(2);
    private final Map<String,Snapshot> cache = new ConcurrentHashMap<>();
    private final Set<String> running = ConcurrentHashMap.newKeySet();

    YouTubeLibrary(JdbcClient db, YouTubeApi api, SyncHistory history,
                   @Value("${memora.youtube.keys:${user.home}/.memora-connectors/youtube}") String keys) {
        this.db = db;
        this.api = api;
        this.history = history;
        this.directory = Path.of(keys);
    }

    @PreDestroy void stop() { worker.shutdownNow(); }

    private record Grant(String owner, String id, String encrypted, String playlist, int minutes) {}
    private record Snapshot(List<YouTubeApi.Playlist> choices, YouTubeApi.Shelf shelf, Instant updated,
                            Instant attempted, String problem) {}
    record View(boolean configured, boolean connected, List<YouTubeApi.Playlist> playlists, String selected,
                int minutes, Instant synced, boolean syncing, String problem, int unavailable, int total,
                int matches, List<YouTubeApi.Video> videos, SyncHistory.Activity activity) {}

    private static final YouTubeApi.Shelf EMPTY = new YouTubeApi.Shelf(List.of(), 0);
    private static final Snapshot NONE = new Snapshot(List.of(), EMPTY, null, Instant.EPOCH, "");

    private Grant find(String owner) {
        return db.sql("SELECT * FROM youtube_grants WHERE owner_name=?").param(owner)
                .query((rs,i) -> new Grant(owner,rs.getString("grant_id"),rs.getString("credential"),
                        rs.getString("playlist"),rs.getInt("minutes"))).optional().orElse(null);
    }

    private Path key(String id) { return directory.resolve(UUID.fromString(id) + ".key"); }

    private String decrypt(Grant grant) {
        try {
            String secret = Files.readString(key(grant.id));
            return Encryptors.delux(secret,grant.id.replace("-","")).decrypt(grant.encrypted);
        } catch (IOException | RuntimeException e) {
            throw new YouTubeApi.Failure("login");
        }
    }

    synchronized void connect(String owner, String token) {
        if (find(owner) != null) throw Connections.conflict();
        String id = UUID.randomUUID().toString();
        String secret = HexFormat.of().formatHex(new SecureRandom().generateSeed(32));
        var encrypted = Encryptors.delux(secret,id.replace("-","")).encrypt(token);
        try {
            Files.createDirectories(directory,PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------")));
            var path = Files.createFile(key(id),PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")));
            Files.writeString(path,secret);
            db.sql("INSERT INTO youtube_grants(owner_name,grant_id,credential) VALUES(?,?,?)")
                    .params(owner,id,encrypted).update();
        } catch (IOException | RuntimeException e) {
            forgetKey(id);
            throw new YouTubeApi.Failure("storage");
        }
        start(find(owner), "manual");
    }

    private boolean forgetKey(String id) {
        try { Files.deleteIfExists(key(id)); return true; }
        catch (IOException e) { return false; }
    }

    boolean disconnect(String owner) {
        String token = null;
        boolean removed;
        synchronized (this) {
            var g = find(owner);
            if (g == null) return true;
            try { token = decrypt(g); } catch (YouTubeApi.Failure ignored) {}
            db.sql("DELETE FROM youtube_grants WHERE grant_id=?").param(g.id).update();
            cache.remove(g.id);
            history.clear(owner, "youtube");
            removed = forgetKey(g.id);
        }
        if (token == null) return false;
        try { api.revoke(token); return removed; }
        catch (RuntimeException error) { return false; }
    }

    private Snapshot snapshot(String id) {
        Snapshot last = cache.getOrDefault(id,NONE);
        if (last.updated != null && last.updated.isBefore(Instant.now().minusSeconds(86400))) {
            var cleared = new Snapshot(List.of(),EMPTY,null,last.attempted,last.problem);
            cache.replace(id,last,cleared);
            return cleared;
        }
        return last;
    }

    private SyncHistory.Activity activity(Grant g) {
        var events = history.recent(g.owner, "youtube");
        var last = events.isEmpty() ? null : events.getFirst();
        int minutes = api.configured() && g.playlist != null && !running.contains(g.id) ? g.minutes : 0;
        return SyncHistory.plan(minutes, last == null ? null : last.at(), last == null ? "" : last.outcome(), events);
    }

    synchronized View view(String owner, String query, int offset) {
        if (offset < 0 || query.length() > 200) throw Connections.badInput();
        Grant g = find(owner);
        Snapshot s = g == null ? NONE : snapshot(g.id);
        var activity = g == null ? null : activity(g);
        String problem = s.problem;
        if (s == NONE && activity != null && !"complete".equals(activity.lastOutcome())) {
            problem = "incomplete".equals(activity.lastOutcome()) ? "partial" : activity.lastOutcome();
        }
        String needle = query.strip().toLowerCase(Locale.ROOT);
        var results = needle.isEmpty() ? s.shelf.videos() : s.shelf.videos().stream()
                .filter(v -> v.title().toLowerCase(Locale.ROOT).contains(needle)
                        || v.author().toLowerCase(Locale.ROOT).contains(needle)
                        || v.description().toLowerCase(Locale.ROOT).contains(needle)).toList();
        return new View(api.configured(),g != null,s.choices,g == null ? null : g.playlist,
                g == null ? 30 : g.minutes,s.shelf == EMPTY ? null : s.updated,g != null && running.contains(g.id),problem,
                s.shelf.unavailable(),s.shelf.videos().size(),results.size(),results.stream().skip(offset).limit(20).toList(),activity);
    }

    synchronized void select(String owner, String playlist, int minutes) {
        Grant g = find(owner);
        if (g == null || running.contains(g.id)) throw Connections.conflict();
        Snapshot s = snapshot(g.id);
        if (!Set.of(0,30,60,360,1440).contains(minutes)
                || s.choices.stream().noneMatch(p -> p.id().equals(playlist))) throw Connections.badInput();
        db.sql("UPDATE youtube_grants SET playlist=?,minutes=? WHERE grant_id=?")
                .params(playlist,minutes,g.id).update();
        if (!Objects.equals(g.playlist,playlist)) {
            history.clear(owner, "youtube");
            cache.put(g.id,new Snapshot(s.choices,EMPTY,s.updated,Instant.EPOCH,""));
        }
        start(find(owner), "manual");
    }

    synchronized void sync(String owner) {
        Grant g = find(owner);
        if (g == null || running.contains(g.id)) throw Connections.conflict();
        start(g, "manual");
    }

    @Scheduled(initialDelay=15000, fixedDelay=60000)
    synchronized void scheduled() {
        for (String owner : db.sql("SELECT owner_name FROM youtube_grants").query(String.class).list()) {
            Grant g = find(owner);
            if (g == null) continue;
            snapshot(g.id); // Enforce the memory-only TTL even on manual and paused connections.
            if (!api.configured() || g.minutes == 0 || g.playlist == null || running.contains(g.id)) continue;
            var plan = activity(g);
            if (plan.history().isEmpty() || (!cache.containsKey(g.id) && "complete".equals(plan.lastOutcome())
                    && !plan.due(Instant.now()))) {
                // Rebuild a memory-only shelf on upgrade or restart without claiming a scheduled pass.
                start(g, "restore");
            } else if (plan.due(Instant.now())) {
                start(g, plan.retrying() ? "retry" : "automatic");
            }
        }
    }

    private void start(Grant grant, String trigger) {
        if (running.add(grant.id)) worker.execute(() -> {
            try { update(grant, trigger); } finally { running.remove(grant.id); }
        });
    }

    private void update(Grant g, String trigger) {
        Snapshot next;
        try {
            String token = api.refresh(decrypt(g));
            var choices = api.playlists(token);
            boolean missing = g.playlist != null && choices.stream().noneMatch(p -> p.id().equals(g.playlist));
            var shelf = missing || g.playlist == null ? EMPTY : api.videos(token,g.playlist);
            next = new Snapshot(choices,shelf,Instant.now(),Instant.now(),missing ? "missing" : "");
        } catch (RuntimeException error) {
            String reason = error instanceof YouTubeApi.Failure ? error.getMessage() : "error";
            Snapshot prior = Set.of("login","denied","missing").contains(reason) ? NONE : snapshot(g.id);
            next = new Snapshot(prior.choices,prior.shelf,prior.updated,Instant.now(),reason);
        }
        // A disconnect or a new grant during network I/O must invalidate the entire result.
        synchronized (this) {
            if (!g.equals(find(g.owner))) return;
            if (g.playlist != null) {
                String outcome = switch (next.problem) {
                    case "" -> "complete";
                    case "partial" -> "incomplete";
                    default -> next.problem;
                };
                boolean success = "complete".equals(outcome);
                history.record(g.owner, "youtube", new SyncHistory.Entry(next.attempted, trigger, outcome,
                        success ? next.shelf.videos().size() : 0, success ? next.shelf.unavailable() : 0));
            }
            cache.put(g.id,next);
        }
    }
}
