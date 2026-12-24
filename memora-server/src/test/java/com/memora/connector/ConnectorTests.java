package com.memora.connector;

import com.memora.memory.CreateMemoryRequest;
import com.memora.memory.MemoryService;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties="spring.datasource.url=jdbc:h2:mem:connectors;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1")
@AutoConfigureMockMvc
class ConnectorTests {
    static final String UI = "/api/v1/connectors", AGENT = "/api/v1/connector-agent";
    static final String ID = "d".repeat(24), ACCOUNT = "a".repeat(64);
    @Autowired Connections links;
    @Autowired SourceImports imports;
    @Autowired MemoryService notes;
    @Autowired JdbcClient db;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    String token, run;

    @BeforeEach
    void setup() {
        db.sql("DELETE FROM memories").update();
        db.sql("DELETE FROM accounts").update();
        db.sql("INSERT INTO accounts(username,password_hash) VALUES ('alice','unused'),('bob','unused')").update();
        token = links.exchange(links.pair("alice","rednote").code()).token();
        run = links.poll(token).run();
    }

    SourceImports.Item item(String id) {
        return new SourceImports.Item(run,ACCOUNT,id,"Travel","Coffee","Writer",
                "https://www.rednote.com/explore/"+id,"post",0);
    }

    @Test
    void pairingIsProtectedShortLivedSingleUseAndRevocable() throws Exception {
        mvc.perform(get(UI)).andExpect(status().isUnauthorized());
        mvc.perform(post(UI+"/rednote/pair").with(user("bob"))).andExpect(status().isForbidden());
        String code = json.readTree(mvc.perform(post(UI+"/rednote/pair").with(user("bob")).with(csrf()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("code").asString();
        mvc.perform(post(AGENT+"/exchange").header("Origin","https://example.test")
                .header("Authorization","Bearer "+code)).andExpect(status().isUnauthorized());
        mvc.perform(post(AGENT+"/exchange").header("Authorization","Bearer "+code)
                .with(r -> { r.setRemoteAddr("192.0.2.1"); return r; })).andExpect(status().isUnauthorized());
        String bob = json.readTree(mvc.perform(post(AGENT+"/exchange").header("Authorization","Bearer "+code))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("token").asString();
        assertThrows(ResponseStatusException.class, () -> links.exchange(code));
        mvc.perform(get("/api/v1/memories").header("Authorization","Bearer "+bob)).andExpect(status().isUnauthorized());
        mvc.perform(post(AGENT+"/poll").with(user("bob"))).andExpect(status().isUnauthorized());
        mvc.perform(delete(UI+"/rednote").with(user("bob")).with(csrf())).andExpect(status().isNoContent());
        assertThrows(ResponseStatusException.class, () -> links.poll(bob));
        String expired = links.pair("bob","rednote").code();
        db.sql("UPDATE source_connections SET pairing_until=? WHERE owner_name='bob'").param(OffsetDateTime.now().minusMinutes(1)).update();
        assertThrows(ResponseStatusException.class, () -> links.exchange(expired));
        assertTrue(links.known(token,run,ACCOUNT).isEmpty());
    }

    @Test
    void replayPreservesCorrectionsProvenanceAndDeletionAcrossReconnections() throws Exception {
        assertThrows(ResponseStatusException.class, () -> imports.ingest(token,item(ID),List.of()));
        assertTrue(links.known(token,run,ACCOUNT).isEmpty());
        assertTrue(imports.ingest(token,item(ID),List.of()));
        var note = notes.recent("alice").getFirst();
        assertEquals("rednote", note.source().provider());
        assertEquals("Writer", note.source().author());
        notes.update("alice",note.id(),new CreateMemoryRequest("Edited","Mine"));
        assertFalse(imports.ingest(token,item(ID),List.of()));
        assertEquals("Edited",notes.recent("alice").getFirst().title());
        assertThrows(ResponseStatusException.class, () -> links.known(token,run,"b".repeat(64)));
        mvc.perform(get("/api/v1/memories/browse").with(user("bob")).param("source","rednote"))
                .andExpect(jsonPath("$.notes").isEmpty());
        mvc.perform(get("/api/v1/memories/browse").with(user("alice")).param("source","local"))
                .andExpect(jsonPath("$.notes").isEmpty());
        mvc.perform(get("/api/v1/memories/browse").with(user("alice")).param("source","rednote").param("q","writer"))
                .andExpect(jsonPath("$.notes[0].source.url").value(item(ID).url()));
        links.disconnect("alice","rednote");
        assertThrows(ResponseStatusException.class, () -> imports.ingest(token,item(ID),List.of()));
        assertTrue(notes.delete("alice",note.id()));
        token = links.exchange(links.pair("alice","rednote").code()).token();
        run = links.poll(token).run();
        assertEquals(List.of(ID),links.known(token,run,ACCOUNT));
        assertFalse(imports.ingest(token,item(ID),List.of()));
        assertTrue(notes.recent("alice").isEmpty());
    }

    @Test
    void sectionsFilterBeforePaginationWithoutChangingTheAccountLibrary() {
        var local = notes.create("alice",new CreateMemoryRequest("Coffee","Walking route"));
        links.known(token,run,ACCOUNT);
        for (int i=1;i<=22;i++) imports.ingest(token,item("%024d".formatted(i)),List.of());
        var first = notes.browse("alice","coffee","all",null,"","imported");
        assertTrue(first.more());
        assertEquals(20,first.notes().size());
        var next = notes.browse("alice","coffee","all",first.notes().getLast().id(),"","imported");
        assertEquals(2,next.notes().size());
        assertTrue(next.notes().stream().allMatch(n -> n.source()!=null));
        assertEquals(local.id(),notes.browse("alice","","all",null,"","local").notes().getFirst().id());
        assertTrue(notes.browse("bob","","all",null,"","imported").notes().isEmpty());
        assertEquals(3,notes.browse("alice","coffee","all",first.notes().getLast().id(),"","").notes().size());
    }

    @Test
    void parallelRetriesCreateOneRecord() throws Exception {
        links.known(token,run,ACCOUNT);
        try (var threads = Executors.newFixedThreadPool(4)) {
            var start = new CountDownLatch(1);
            var jobs = java.util.stream.IntStream.range(0,8).mapToObj(i -> threads.submit(() -> {
                start.await();
                return imports.ingest(token,item(ID),List.of());
            })).toList();
            start.countDown();
            int count = 0;
            for (var job : jobs) if (job.get(10,TimeUnit.SECONDS)) count++;
            assertEquals(1,count);
            assertEquals(1,notes.recent("alice").size());
        }
    }

    @Test
    void accountAndUserScopeAreIndependent() {
        for (String user : List.of("alice","bob")) {
            for (String account : List.of(ACCOUNT,"b".repeat(64))) {
                links.disconnect(user,"rednote");
                String key = links.exchange(links.pair(user,"rednote").code()).token();
                String current = links.poll(key).run();
                assertTrue(links.known(key,current,account).isEmpty());
                var item = new SourceImports.Item(current,account,ID,"Guide","Body","Author",item(ID).url(),"post",0);
                assertTrue(imports.ingest(key,item,List.of()));
            }
            assertEquals(2,notes.recent(user).size());
        }
    }

    @Test
    void staleWorkersCannotWriteAndVerificationStopsTheSchedule() {
        assertNull(links.poll(token));
        links.settings("alice","rednote",30);
        assertThrows(ResponseStatusException.class, () -> links.settings("alice","rednote",1));
        db.sql("UPDATE source_connections SET last_seen=?").param(OffsetDateTime.now().minusMinutes(6)).update();
        var replacement = links.poll(token);
        assertTrue(replacement.full());
        assertThrows(ResponseStatusException.class, () -> links.known(token,run,ACCOUNT));
        links.finish(token, new Connections.Result(replacement.run(),true,"verification",null,0,0));
        assertNull(links.poll(token));
        links.queue("alice","rednote");
        var manual = links.poll(token);
        assertTrue(manual.interactive());
        links.known(token,manual.run(),ACCOUNT);
        links.finish(token,new Connections.Result(manual.run(),true,"complete",10,8,0));
        assertNull(links.poll(token));
        assertEquals("partial",view().status());
        db.sql("UPDATE source_connections SET last_sync=?").param(OffsetDateTime.now().minusHours(1)).update();
        var next = links.poll(token);
        assertFalse(next.full());
        links.finish(token,new Connections.Result(next.run(),false,"complete",11,2,0));
        assertEquals("partial",view().status());
        assertEquals(8,view().scanned());
    }

    private Connections.View view() {
        return links.views("alice").stream().filter(v->v.provider().equals("rednote")).findFirst().orElseThrow();
    }

    @Test
    void invalidImagesRollbackTheWholeNoteAndSignedLinksNeverEnterTheDatabase() {
        links.known(token,run,ACCOUNT);
        var signed = new SourceImports.Item(run,ACCOUNT,ID,"Guide","Body","Author",item(ID).url()+"?secret=x","post",0);
        assertThrows(ResponseStatusException.class, () -> imports.ingest(token,signed,List.of()));
        var photo = new SourceImports.Item(run,ACCOUNT,ID,"Guide","Body","Author",item(ID).url(),"post",1);
        assertThrows(ResponseStatusException.class, () -> imports.ingest(token,photo,List.of()));
        assertThrows(ResponseStatusException.class, () -> imports.ingest(token,photo,
                List.of(new MockMultipartFile("bad",new byte[]{1,2,3}))));
        assertTrue(notes.recent("alice").isEmpty());
        assertTrue(links.known(token,run,ACCOUNT).isEmpty());
        assertTrue(imports.ingest(token,item(ID),List.of()));
    }

    @Test
    void transientFailureBacksOffAndSuccessfulRetryRestoresSchedule() {
        links.settings("alice","rednote",1440);
        links.finish(token,new Connections.Result(run,true,"network",null,0,0));
        assertNull(links.poll(token));
        for (int minutes : new int[]{5,15,60,1440}) {
            var plan = rednoteActivity();
            assertEquals(plan.history().getFirst().at().plusSeconds(60L*minutes),plan.nextSync());
            assertEquals(minutes != 1440,plan.retrying());
            db.sql("UPDATE sync_history SET finished_at=? WHERE owner_name='alice'")
                    .param(OffsetDateTime.now().minusDays(2)).update();
            var next = links.poll(token);
            assertFalse(next.interactive());
            links.finish(token,new Connections.Result(next.run(),true,minutes == 1440 ? "complete" : "network",1,1,0));
        }
        assertEquals("automatic", rednoteActivity().history().getFirst().trigger());
        assertNull(links.poll(token));
        assertTrue(links.views("bob").stream().allMatch(v -> v.activity() == null));
        for (int i=0;i<10;i++) {
            links.queue("alice","rednote");
            links.finish(token,new Connections.Result(links.poll(token).run(),true,"verification",null,0,0));
        }
        assertEquals(10,rednoteActivity().history().size());
        assertEquals(10,db.sql("SELECT COUNT(*) FROM sync_history").query(Integer.class).single());
        assertNull(rednoteActivity().nextSync());
        links.disconnect("alice","rednote");
        assertTrue(rednoteActivity().history().isEmpty());
    }

    private SyncHistory.Activity rednoteActivity() {
        return links.views("alice").stream().filter(v -> v.provider().equals("rednote")).findFirst().orElseThrow().activity();
    }
}
