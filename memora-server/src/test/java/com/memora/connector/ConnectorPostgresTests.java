package com.memora.connector;

import com.memora.memory.MemoryService;
import com.memora.memory.OrganizationController;
import com.memora.account.Accounts;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

import static org.junit.jupiter.api.Assertions.*;

@EnabledIfEnvironmentVariable(named="MEMORA_CONNECTOR_PG_PORT", matches="[0-9]{4,5}")
@SpringBootTest(properties={
    "spring.datasource.url=jdbc:postgresql://127.0.0.1:${MEMORA_CONNECTOR_PG_PORT}/connector_test",
    "spring.datasource.username=connector_test","spring.datasource.password=${MEMORA_CONNECTOR_PG_PASSWORD}",
    "memora.search.background-index=false"})
@Transactional
class ConnectorPostgresTests {
    @Autowired Connections links;
    @Autowired SourceImports imports;
    @Autowired MemoryService memories;
    @Autowired JdbcClient db;
    @Autowired Accounts accounts;

    @Test
    void relatedCanCrossProvidersButNeverOwners() {
        String alice = UUID.randomUUID().toString(), bob = UUID.randomUUID().toString();
        long anchor = 0, match = 0;
        String vector = "[1" + ",0".repeat(1023) + "]";
        for (String user : List.of(alice,bob)) {
            db.sql("INSERT INTO accounts(username,password_hash) VALUES (?,'unused')").param(user).update();
            for (String source : List.of("rednote","github")) {
                String token = links.exchange(links.pair(user,source).code()).token();
                String run = links.poll(token).run();
                String account = "c".repeat(64);
                links.known(token,run,account);
                boolean repo = "github".equals(source);
                String key = repo ? "123" : "f".repeat(24);
                var item = new SourceImports.Item(run,account,key,"Example","Reference","Writer",
                        repo ? "https://github.com/example/guide" : "https://www.rednote.com/explore/"+key,
                        repo ? "link" : "post",0);
                assertTrue(imports.ingest(token,item,List.of()));
                long id = memories.browse(user,"","all",null,"",source).notes().getFirst().id();
                db.sql("INSERT INTO note_chunks(memory_id,ordinal,model,excerpt,embedding) VALUES (?,0,'test','Reference',CAST(? AS vector))")
                        .params(id,vector).update();
                if (user.equals(alice)) {
                    if (repo) match = id;
                    else anchor = id;
                }
            }
        }
        // Exercise the production pgvector query without running Ollama or any background job.
        var organizer = new OrganizationController(accounts,db,"test",true);
        var auth = UsernamePasswordAuthenticationToken.authenticated(alice,"",List.of());
        var related = organizer.related(auth,anchor);
        assertEquals(1,related.size());
        assertEquals(match,related.getFirst().id());
    }

    @Test
    void flywayAndRealPostgresLifecycle() {
        var user = UUID.randomUUID().toString();
        var account = "e".repeat(64);
        db.sql("INSERT INTO accounts(username,password_hash) VALUES (?,'unused')").param(user).update();
        String token = links.exchange(links.pair(user,"rednote").code()).token();
        String run = links.poll(token).run();
        links.known(token,run,account);
        String key = "1".repeat(24);
        var item = new SourceImports.Item(run,account,key,"Guide","Text","Writer",
                "https://www.rednote.com/explore/"+key,"post",0);
        assertTrue(imports.ingest(token,item,List.of()));
        assertFalse(imports.ingest(token,item,List.of()));
        links.finish(token,new Connections.Result(run,true,"complete",1,1,0));
        var view = links.views(user).stream().filter(v->v.provider().equals("rednote")).findFirst().orElseThrow();
        assertEquals(1,view.imported());
        assertNotNull(view.lastSync());
        assertEquals("complete",view.activity().history().getFirst().outcome());
        assertEquals("manual",view.activity().history().getFirst().trigger());
        var saved = memories.browse(user,"writer","all",null,"","rednote").notes().getFirst();
        assertEquals("rednote",saved.source().provider());
        assertTrue(memories.delete(user,saved.id()));
        links.queue(user,"rednote");
        String newRun = links.poll(token).run();
        assertEquals(List.of(key),links.known(token,newRun,account));
        links.finish(token,new Connections.Result(newRun,true,"verification",null,0,0));
        assertNull(links.poll(token));
    }
}
