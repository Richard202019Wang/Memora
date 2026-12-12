package com.memora.batch;

import com.memora.memory.CreateMemoryRequest;
import com.memora.memory.MemoryService;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:imports;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "memora.imports.enabled=false"})
@AutoConfigureMockMvc
@WithMockUser("alice")
class BatchImportsTests {
    private static final String API = "/api/v1/imports";
    private final UUID id = UUID.randomUUID();
    private final String input = """
            {"requestId":"%s","notes":[{"title":"Title","content":"First note"},{"title":"标题","content":"第二条"}]}
            """.formatted(id);
    @Autowired MockMvc mvc;
    @Autowired JdbcClient db;
    @Autowired TransactionTemplate transactions;
    @Autowired BatchImports imports;
    @Autowired MemoryService service;

    @BeforeEach
    void setUp() {
        db.sql("INSERT INTO accounts (username) VALUES ('alice'),('bob')").update();
    }

    @AfterEach
    void tearDown() {
        db.sql("DELETE FROM text_imports").update();
        db.sql("DELETE FROM memories").update();
        db.sql("DELETE FROM accounts").update();
    }

    private BatchWorker worker() { return new BatchWorker(db, service, transactions); }

    private void submit() throws Exception {
        mvc.perform(post(API).with(csrf()).contentType(APPLICATION_JSON).content(input))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.requestId").value(id.toString()))
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.notes").doesNotExist());
    }

    @Test
    void replayAcrossRestartCreatesEveryNoteOnce() throws Exception {
        mvc.perform(get(API + "/latest")).andExpect(status().isNoContent());
        submit();
        assertTrue(worker().processNext());
        submit();
        mvc.perform(get(API + "/latest")).andExpect(status().isOk()).andExpect(jsonPath("$.saved").value(1));
        assertTrue(worker().processNext());
        assertFalse(worker().processNext());
        submit();
        mvc.perform(get(API + "/" + id)).andExpect(jsonPath("$.state").value("complete"));
        assertEquals(List.of("First note","第二条"), db.sql("SELECT content FROM memories ORDER BY id")
                .query(String.class).list());
        assertEquals(0, db.sql("SELECT count(*) FROM text_import_items").query(Integer.class).single());
        mvc.perform(post(API).with(csrf()).contentType(APPLICATION_JSON).content(input.replace("First","Other")))
                .andExpect(status().isConflict());
    }

    @Test
    void protectsEveryActionAndKeepsOnlyCommittedItemsOnStop() throws Exception {
        mvc.perform(post(API).contentType(APPLICATION_JSON).content(input)).andExpect(status().isForbidden());
        submit();
        mvc.perform(get(API + "/latest").with(user("bob"))).andExpect(status().isNoContent());
        mvc.perform(get(API + "/" + id).with(user("bob"))).andExpect(status().isNotFound());
        mvc.perform(delete(API + "/" + id).with(user("bob")).with(csrf())).andExpect(status().isNotFound());
        mvc.perform(post(API + "/" + id + "/retry").with(user("bob")).with(csrf())).andExpect(status().isNotFound());
        mvc.perform(post(API).with(csrf()).contentType(APPLICATION_JSON)
                        .content(input.replace(id.toString(),UUID.randomUUID().toString())))
                .andExpect(status().isConflict());
        assertTrue(worker().processNext());
        mvc.perform(delete(API + "/" + id).with(csrf())).andExpect(jsonPath("$.state").value("stopped"))
                .andExpect(jsonPath("$.saved").value(1));
        submit();
        assertFalse(worker().processNext());
        assertEquals(1, service.recent("alice").size());
        assertEquals(0, db.sql("SELECT count(*) FROM text_import_items").query(Integer.class).single());
        mvc.perform(post(API).with(user("bob")).with(csrf()).contentType(APPLICATION_JSON).content(input))
                .andExpect(status().isAccepted()).andExpect(jsonPath("$.saved").value(0));
    }

    @Test
    void rejectsBadFilesBeforeWritingAnyRows() throws Exception {
        for (String bad : List.of(input.replace("第二条"," "), input.replace("第二条", "\\u0000"),
                input.replace("First note", "x".repeat(10001)), input.replace("Title", ""),
                input.substring(0, input.indexOf('[')) + "[null]}", input.substring(0, input.indexOf('[')) + "[]}")) {
            mvc.perform(post(API).with(csrf()).contentType(APPLICATION_JSON).content(bad))
                    .andExpect(status().isBadRequest());
        }
        assertTrue(imports.latest("alice").isEmpty());
    }

    @Test
    void rollbackAfterInsertLeavesNoDuplicateAndPausesAfterThreeFailures() throws Exception {
        submit();
        var failing = new MemoryService(db, event -> { throw new IllegalStateException("Interrupted save"); }, 0);
        for (int i = 0; i < 3; i++) {
            db.sql("UPDATE text_imports SET next_due=CURRENT_TIMESTAMP").update();
            assertFalse(new BatchWorker(db, failing, transactions).processNext());
            assertEquals(0, imports.read("alice",id).saved());
            assertTrue(service.recent("alice").isEmpty());
        }
        assertEquals("paused", imports.read("alice",id).state());
        mvc.perform(post(API + "/" + id + "/retry").with(csrf())).andExpect(jsonPath("$.state").value("pending"));
        assertTrue(worker().processNext());
        assertTrue(worker().processNext());
        assertEquals(2, service.recent("alice").size());
    }

    @Test
    void concurrentConsumersDoNotDuplicateNotes() throws Exception {
        var notes = java.util.stream.IntStream.range(0,12)
                .mapToObj(i -> new CreateMemoryRequest("Title", "Entry " + i)).toList();
        var batch = new BatchController.Input(id, notes);
        try (var pool = Executors.newFixedThreadPool(3)) {
            Future<?> first = pool.submit(() -> imports.submit("alice", batch));
            Future<?> replay = pool.submit(() -> imports.submit("alice", batch));
            first.get();
            replay.get();
            var runs = java.util.stream.IntStream.range(0,3).mapToObj(i -> pool.submit(() -> {
                var consumer = worker();
                while (consumer.processNext()) { /* Drain all available work. */ }
            })).toList();
            for (Future<?> run : runs) run.get();
        }
        assertEquals("complete", imports.read("alice",id).state());
        assertEquals(notes.stream().map(CreateMemoryRequest::content).toList(),
                db.sql("SELECT content FROM memories ORDER BY id").query(String.class).list());
    }
}
