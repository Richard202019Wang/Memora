package com.memora.assistant;

import com.memora.memory.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;
import static org.junit.jupiter.api.Assertions.*;

@EnabledIfEnvironmentVariable(named="MEMORA_CONNECTOR_PG_PORT",matches="[0-9]{4,5}")
@SpringBootTest(properties={
        "spring.datasource.url=jdbc:postgresql://127.0.0.1:${MEMORA_CONNECTOR_PG_PORT}/connector_test",
        "spring.datasource.username=connector_test","spring.datasource.password=${MEMORA_CONNECTOR_PG_PASSWORD}",
        "memora.search.background-index=false"})
@Transactional
class MapPostgresTests {
    @Autowired JdbcClient db;
    @Autowired MemoryService notes;
    @Autowired NearbyPlaces places;
    @Autowired ObjectMapper json;

    @Test
    void onlyScopedQueriesApplySpatialFiltersBeforeSemanticRanking() {
        boolean postgis="1".equals(System.getenv("MEMORA_TEST_POSTGIS"));
        assertEquals(postgis,db.sql("SELECT 1 FROM pg_indexes WHERE indexname='place_pins_geo'").query(Integer.class).optional().isPresent());
        String owner=UUID.randomUUID().toString();
        db.sql("INSERT INTO accounts(username,password_hash) VALUES (?,'unused')").param(owner).update();
        String vector="[1"+",0".repeat(1023)+"]";
        for (int i=0;i<3;i++) {
            var note=notes.create(owner,new CreateMemoryRequest("Morning coffee","Coffee near the lake"));
            if (i==2) db.sql("INSERT INTO place_pins(owner_name,memory_id,label,address) VALUES (?,?,?,?)")
                    .params(owner,note.id(),"Unlocated","22 Garden Avenue").update();
            if (i!=0) db.sql("UPDATE memories SET source_provider='test' WHERE id=?").param(note.id()).update();
            db.sql("INSERT INTO note_chunks(memory_id,ordinal,model,excerpt,embedding) VALUES (?,0,'test','Coffee near the lake',CAST(? AS vector))")
                    .params(note.id(),vector).update();
            db.sql("INSERT INTO place_pins(owner_name,memory_id,label,latitude,longitude) VALUES (?,?,?,0,?)")
                    .params(owner,note.id(),"Cafe "+i,i==2 ? 0 : -179.999).update();
        }
        assertEquals(1,places.within(owner,new NearbyPlaces.Area(0d,0d,1d)).size());
        var nearby=places.within(owner,new NearbyPlaces.Area(0d,179.999,1d));
        assertEquals(2,nearby.size());
        assertEquals(222.39,nearby.getFirst().meters(),0.1);
        var index=new NoteIndex(db,null,null,null,json,null,"test") {
            @Override String questionVector(String user,String text) { return vector; }
        };
        var ids=Set.of(nearby.getFirst().memoryId(),nearby.getLast().memoryId());
        assertEquals(3,index.retrieve(owner,"coffee").size());
        assertEquals(ids,index.retrieve(owner,"coffee",ids).stream().map(NoteIndex.Hit::id).collect(java.util.stream.Collectors.toSet()));
        assertTrue(index.retrieve(owner,"coffee",Set.of()).isEmpty());
    }

    @Test
    void staleExtractionCannotPublishAndBackfillPreservesAnExistingPurpose() {
        String user=UUID.randomUUID().toString();
        db.sql("INSERT INTO accounts(username,password_hash) VALUES (?,'unused')").param(user).update();
        var note=notes.create(user,new CreateMemoryRequest("Journey","Arrival in Freetown"));
        db.sql("UPDATE memories SET organized_revision=content_revision,suggested_purpose='idea' WHERE id=?").param(note.id()).update();
        db.sql("INSERT INTO note_chunks(memory_id,ordinal,model,excerpt,embedding) VALUES (?,0,'test','Arrival in Freetown',CAST(? AS vector))")
                .params(note.id(),"[1"+",0".repeat(1023)+"]").update();
        var organizer=new NoteOrganizer(db,null,null,json,"http://127.0.0.1:11434","test","test");
        try {
            var job=organizer.claim();
            assertTrue(job.organized());
            var decision=new NoteOrganizer.Decision("plan",List.of(),List.of(
                    new NoteOrganizer.Mention("Freetown","Arrival in Freetown")));
            organizer.publish(job,decision);
            assertEquals(1,db.sql("SELECT count(*) FROM place_suggestions WHERE memory_id=?").param(note.id()).query(Integer.class).single());
            assertEquals("idea",notes.find(user,note.id()).orElseThrow().purpose());
            db.sql("DELETE FROM place_suggestions WHERE memory_id=?").param(note.id()).update();
            notes.update(user,note.id(),new CreateMemoryRequest("Changed","No plans"));
            organizer.publish(job,decision);
            assertEquals(0,db.sql("SELECT count(*) FROM place_suggestions WHERE memory_id=?").param(note.id()).query(Integer.class).single());
        } finally { organizer.stop(); }
    }
}
