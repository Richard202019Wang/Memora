package com.memora.assistant;

import com.memora.account.Accounts;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.core.Authentication;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AssistantReadinessTests {
    @Test
    void waitsForOneBatchRechecksTheDatabaseAndReportsLargerImportsImmediately() throws Exception {
        var db = JdbcClient.create(new DriverManagerDataSource(
                "jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=PostgreSQL;DB_CLOSE_DELAY=-1", "sa", ""));
        db.sql("CREATE TABLE memories(id BIGINT, owner_name TEXT)").update();
        db.sql("CREATE TABLE note_chunks(memory_id BIGINT, model TEXT, ordinal INT)").update();
        db.sql("INSERT INTO memories VALUES (1,'recent'),(2,'changed'),(3,'bulk'),(4,'bulk'),(5,'bulk'),(6,'bulk')").update();
        db.sql("INSERT INTO note_chunks VALUES (1,'old',0),(1,'current',1)").update();
        var index = new NoteIndex(db, null, null, null, null, null, "current");
        index.stopIndexing();
        var release = new CountDownLatch(1);
        var worker = Executors.newSingleThreadScheduledExecutor(Thread.ofVirtual().factory());
        var batches = new NoteIndex.IndexBatches(owner -> {
            if (owner.equals("recent")) {
                db.sql("INSERT INTO note_chunks VALUES (1,'current',0)").update();
            } else if (owner.equals("bulk")) {
                try {
                    release.await(10, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }
            // A concurrent edit can prevent a batch from publishing a chunk.
            return false;
        }, worker);
        ReflectionTestUtils.setField(index, "batches", batches);
        try (var requests = Executors.newVirtualThreadPerTaskExecutor()) {
            assertTrue(index.readyForSearch("recent"));
            assertFalse(index.readyForSearch("changed"));
            assertFalse(requests.submit(() -> index.readyForSearch("bulk")).get(2, TimeUnit.SECONDS));
            assertTrue(index.readyForSearch("recent"));
        } finally {
            release.countDown();
            index.stopIndexing();
        }
    }

    @Test
    void titleOnlyIndexCannotMaskFailedExtraction() {
        // H2's normal schema omits pgvector. Only the readiness columns are needed here.
        var db = JdbcClient.create(new DriverManagerDataSource(
                "jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=PostgreSQL;DB_CLOSE_DELAY=-1", "sa", ""));
        db.sql("CREATE TABLE memories(id BIGINT, owner_name TEXT, analysis_status TEXT)").update();
        db.sql("CREATE TABLE note_chunks(memory_id BIGINT, model TEXT, answer_lines TEXT)").update();
        db.sql("INSERT INTO memories VALUES (1,'owner','ready'), (2,'other','failed')").update();
        var accounts = mock(Accounts.class);
        var user = mock(Authentication.class);
        when(accounts.requireUsername(user)).thenReturn("owner");
        var api = new AssistantController(accounts, null, db, null);
        ReflectionTestUtils.setField(api, "embeddingModel", "test-model");
        assertEquals(404, api.readiness(user, 2).getStatusCode().value());
        assertEquals("preparing", api.readiness(user, 1).getBody().get("status"));
        db.sql("INSERT INTO note_chunks VALUES (1,'test-model','title')").update();
        assertEquals("ready", api.readiness(user, 1).getBody().get("status"));
        db.sql("UPDATE memories SET analysis_status='pending' WHERE id=1").update();
        assertEquals("preparing", api.readiness(user, 1).getBody().get("status"));
        db.sql("UPDATE memories SET analysis_status='failed' WHERE id=1").update();
        assertEquals("failed", api.readiness(user, 1).getBody().get("status"));
    }
}
