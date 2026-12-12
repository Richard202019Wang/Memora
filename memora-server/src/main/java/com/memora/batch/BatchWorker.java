package com.memora.batch;

import com.memora.memory.CreateMemoryRequest;
import com.memora.memory.MemoryService;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.annotation.PreDestroy;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

@Component
@ConditionalOnProperty(name = "memora.imports.enabled", havingValue = "true", matchIfMissing = true)
public class BatchWorker {
    private static final Logger log = LoggerFactory.getLogger(BatchWorker.class);
    private final JdbcClient db;
    private final MemoryService memories;
    private final TransactionTemplate transactions;
    private ScheduledExecutorService scheduler;

    BatchWorker(JdbcClient db, MemoryService memories, TransactionTemplate transactions) {
        this.db = db;
        this.memories = memories;
        this.transactions = transactions;
    }

    // Use a dedicated thread so a long local image analysis cannot block text imports.
    @EventListener(ApplicationReadyEvent.class)
    void start() {
        scheduler = Executors.newSingleThreadScheduledExecutor(
                Thread.ofPlatform().daemon().name("memora-import").factory());
        scheduler.scheduleWithFixedDelay(this::tick, 0, 500, TimeUnit.MILLISECONDS);
    }

    @PreDestroy
    void stop() {
        if (scheduler != null) scheduler.shutdown();
    }

    private void tick() {
        try {
            for (int i = 0; i < 5 && !scheduler.isShutdown(); i++) {
                if (!processNext()) break;
            }
        } catch (RuntimeException failure) {
            // Leave the scheduler alive during a database outage. Never log an imported payload.
            log.warn("Could not process text import ({})", failure.getClass().getSimpleName());
        }
    }

    private record Job(long id, String owner, int saved, int attempts) {}

    boolean processNext() {
        var claimed = new AtomicReference<Job>();
        try {
            return Boolean.TRUE.equals(transactions.execute(tx -> {
                // No model or network calls occur while holding this row lock.
                var candidate = db.sql("""
                        SELECT id,owner_name,saved,attempts FROM text_imports
                        WHERE state='pending' AND next_due<=CURRENT_TIMESTAMP
                        ORDER BY next_due,id LIMIT 1 FOR UPDATE SKIP LOCKED
                        """).query((r,n) -> new Job(r.getLong(1), r.getString(2), r.getInt(3), r.getInt(4))).optional();
                if (candidate.isEmpty()) return false;
                var job = candidate.get();
                claimed.set(job);
                var note = db.sql("SELECT title,content FROM text_import_items WHERE import_id=? AND ordinal=?")
                        .params(job.id(), job.saved())
                        .query((r,n) -> new CreateMemoryRequest(r.getString(1), r.getString(2))).single();
                memories.create(job.owner(), note);
                db.sql("DELETE FROM text_import_items WHERE import_id=? AND ordinal=?")
                        .params(job.id(), job.saved()).update();
                db.sql("""
                        UPDATE text_imports SET saved=saved+1,attempts=0,next_due=CURRENT_TIMESTAMP,
                            state=CASE WHEN saved+1=total THEN 'complete' ELSE 'pending' END
                        WHERE id=?
                        """).param(job.id()).update();
                return true;
            }));
        } catch (RuntimeException error) {
            Job job = claimed.get();
            if (job == null) throw error;
            // The failed transaction rolled back. Another process may already have saved this item.
            db.sql("""
                    UPDATE text_imports SET attempts=attempts+1,next_due=?,
                        state=CASE WHEN attempts>=2 THEN 'paused' ELSE 'pending' END
                    WHERE id=? AND saved=? AND attempts=? AND state='pending'
                    """).params(Timestamp.from(Instant.now().plusSeconds(5L << job.attempts())), job.id(),
                        job.saved(), job.attempts()).update();
            log.warn("Text import attempt {} failed ({})", job.attempts()+1, error.getClass().getSimpleName());
            return false;
        }
    }

    // Standalone mode shares only PostgreSQL with an already migrated Memora instance.
    public static void main(String[] args) throws InterruptedException {
        String mode = args.length == 0 ? "" : args[0];
        if (args.length > 1 || !mode.isEmpty() && !mode.equals("--once") && !mode.equals("--drain")) {
            throw new IllegalArgumentException("Expected --once, --drain or no argument");
        }
        var config = new HikariConfig();
        config.setJdbcUrl(require("MEMORA_DB_URL"));
        config.setUsername(System.getenv().getOrDefault("MEMORA_DB_USER", "memora"));
        config.setPassword(require("MEMORA_DB_PASSWORD"));
        config.setMaximumPoolSize(1);
        try (var pool = new HikariDataSource(config)) {
            var db = JdbcClient.create(pool);
            var tx = new TransactionTemplate(new JdbcTransactionManager(pool));
            // The regular web node's background scan discovers new notes committed by other nodes.
            var worker = new BatchWorker(db, new MemoryService(db, event -> {}, 0), tx);
            if (mode.isEmpty()) {
                worker.start();
                Runtime.getRuntime().addShutdownHook(new Thread(worker::stop));
                worker.scheduler.awaitTermination(Long.MAX_VALUE, TimeUnit.DAYS);
            } else {
                int saved = 0;
                while (worker.processNext()) {
                    saved++;
                    if (mode.equals("--once")) break;
                }
                System.out.println("Saved notes = " + saved);
            }
        }
    }

    private static String require(String key) {
        String value = System.getenv(key);
        if (value == null || value.isBlank()) throw new IllegalArgumentException("Required environment variable " + key);
        return value;
    }
}
