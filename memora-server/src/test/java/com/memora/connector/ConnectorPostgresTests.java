package com.memora.connector;

import com.memora.memory.MemoryService;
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
