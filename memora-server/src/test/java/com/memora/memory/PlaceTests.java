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
}
