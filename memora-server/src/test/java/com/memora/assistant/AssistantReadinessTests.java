package com.memora.assistant;

import com.memora.account.Accounts;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.core.Authentication;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AssistantReadinessTests {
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
