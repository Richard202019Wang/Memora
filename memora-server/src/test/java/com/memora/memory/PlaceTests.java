package com.memora.memory;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@WithMockUser("alice")
class PlaceTests {
    @Autowired MockMvc mvc;
    @Autowired MemoryService notes;
    @Autowired JdbcClient db;
    long id;
    String url;
    private static final String PIN = """
            {"label":"Central Park","latitude":40.78,"longitude":-73.96}
            """;

    @BeforeEach
    void seed() {
        db.sql("INSERT INTO accounts(username,password_hash) VALUES ('alice','unused'), ('bob','unused')").update();
        id = notes.create("alice",new CreateMemoryRequest("A walk","Weekend")).id();
        url = "/api/v1/memories/"+id+"/place";
    }

    @Test
    void pinIsPrivateAndDoesNotOutliveItsNote() throws Exception {
        mvc.perform(get(url)).andExpect(status().isNoContent());
        mvc.perform(put(url).contentType(APPLICATION_JSON).content(PIN)).andExpect(status().isForbidden());
        mvc.perform(put(url).with(csrf()).contentType(APPLICATION_JSON).content(PIN)).andExpect(status().isNoContent());
        mvc.perform(put(url).with(csrf()).with(user("bob")).contentType(APPLICATION_JSON).content(PIN))
                .andExpect(status().isNotFound());
        mvc.perform(get(url).with(user("bob"))).andExpect(status().isNoContent());
        mvc.perform(delete(url).with(user("bob")).with(csrf())).andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/places").with(user("bob"))).andExpect(jsonPath("$").isEmpty());
        mvc.perform(get(url)).andExpect(jsonPath("$.latitude").value(40.78));
        mvc.perform(put(url).with(csrf()).contentType(APPLICATION_JSON).content(PIN.replace("Central Park","公园")))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/places")).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].label").value("公园"));
        notes.delete("alice",id);
        mvc.perform(get("/api/v1/places")).andExpect(jsonPath("$").isEmpty());
    }

    @Test
    void invalidCoordinatesCannotCreatePinsAndRemovalKeepsNote() throws Exception {
        for (String bad : new String[]{PIN.replace("40.78","91"),PIN.replace("-73.96","-181"),
                PIN.replace("Central Park","  "),PIN.replace("40.78","null")}) {
            mvc.perform(put(url).with(csrf()).contentType(APPLICATION_JSON).content(bad))
                    .andExpect(status().isBadRequest());
        }
        mvc.perform(put(url).with(csrf()).contentType(APPLICATION_JSON).content(PIN)).andExpect(status().isNoContent());
        mvc.perform(delete(url).with(csrf())).andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/memories/"+id)).andExpect(status().isOk());
        mvc.perform(get("/api/v1/places")).andExpect(jsonPath("$").isEmpty());
    }

    @Test
    void reviewIsIsolatedRevisionBoundAndCanCreateSeveralPlaces() throws Exception {
        db.sql("""
                INSERT INTO place_suggestions(owner_name,memory_id,source_revision,label,context_text)
                SELECT owner_name,id,content_revision,'多伦多','多伦多' FROM memories WHERE id=?
                """).param(id).update();
        long suggestion = db.sql("SELECT id FROM place_suggestions WHERE memory_id=?").param(id).query(Long.class).single();
        mvc.perform(get("/api/v1/places/suggestions").with(user("bob"))).andExpect(jsonPath("$").isEmpty());
        mvc.perform(delete("/api/v1/places/suggestions/"+suggestion).with(user("bob")).with(csrf())).andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/places/suggestions").param("memoryId",String.valueOf(id))).andExpect(jsonPath("$[0].matches[0].label").value("Toronto"));
        mvc.perform(get("/api/v1/places")).andExpect(jsonPath("$").isEmpty());
        String confirm = PIN.replace("}",",\"suggestionId\":"+suggestion+"}");
        mvc.perform(post(url).with(csrf()).contentType(APPLICATION_JSON).content(confirm)).andExpect(status().isNoContent());
        mvc.perform(post(url).with(csrf()).contentType(APPLICATION_JSON).content(confirm)).andExpect(status().isConflict());
        mvc.perform(post(url).with(csrf()).contentType(APPLICATION_JSON).content(PIN.replace("Central Park","Garden").replace("40.78","40.79"))).andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/places")).andExpect(jsonPath("$.length()").value(2));
        mvc.perform(get("/api/v1/places/suggestions")).andExpect(jsonPath("$").isEmpty());
        long other = db.sql("SELECT MAX(id) FROM place_pins WHERE memory_id=?").param(id).query(Long.class).single();
        mvc.perform(delete(url+"/"+other).with(csrf())).andExpect(status().isNoContent());
        mvc.perform(get(url)).andExpect(jsonPath("$.label").value("Central Park"));
    }

    @Test
    void nearbyCheckRespectsDistanceOwnershipAndDateline() throws Exception {
        String area = """
                {"latitude":0,"longitude":179.999,"radiusKm":1}
                """;
        mvc.perform(post(url).with(csrf()).contentType(APPLICATION_JSON).content(PIN)).andExpect(status().isNoContent());
        mvc.perform(post(url).with(csrf()).contentType(APPLICATION_JSON)
                .content(PIN.replace("40.78","0").replace("-73.96","-179.999"))).andExpect(status().isNoContent());
        mvc.perform(post("/api/v1/places/nearby").with(csrf()).contentType(APPLICATION_JSON).content(area))
                .andExpect(jsonPath("$.length()").value(1)).andExpect(jsonPath("$[0].meters").isNumber());
        mvc.perform(post("/api/v1/places/nearby").with(user("bob")).with(csrf()).contentType(APPLICATION_JSON).content(area))
                .andExpect(jsonPath("$").isEmpty());
        mvc.perform(post("/api/v1/places/nearby").with(csrf()).contentType(APPLICATION_JSON)
                .content(area.replace(":1}",":-1}"))).andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/places/ask").with(user("bob")).with(csrf()).contentType(APPLICATION_JSON)
                .content("{\"area\":"+area+",\"input\":{\"question\":\"Any photos?\",\"language\":\"en\"}}"))
                .andExpect(jsonPath("$.findings").isEmpty());
    }

    @Test
    void suggestedPlacesExpireOnEditAndRejectStaleConfirmation() throws Exception {
        db.sql("""
                INSERT INTO place_suggestions(owner_name,memory_id,source_revision,label,context_text)
                SELECT owner_name,id,content_revision,'Example','Example' FROM memories WHERE id=?
                """).param(id).update();
        long suggestion=db.sql("SELECT id FROM place_suggestions WHERE memory_id=?").param(id).query(Long.class).single();
        notes.update("alice",id,new CreateMemoryRequest("Edited","Different plans"));
        mvc.perform(get("/api/v1/places/suggestions")).andExpect(jsonPath("$").isEmpty());
        mvc.perform(post(url).with(csrf()).contentType(APPLICATION_JSON)
                .content(PIN.replace("}",",\"suggestionId\":"+suggestion+"}"))).andExpect(status().isConflict());
        mvc.perform(get("/api/v1/places")).andExpect(jsonPath("$").isEmpty());
    }
}
