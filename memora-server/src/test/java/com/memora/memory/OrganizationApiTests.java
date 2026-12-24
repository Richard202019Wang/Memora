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

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@WithMockUser("alice")
@Transactional
class OrganizationApiTests {
    private static final String ROOT = "/api/v1/memories";
    private static final String AGENDA = "/api/v1/reminders";
    @Autowired MockMvc mvc;
    @Autowired MemoryService service;
    @Autowired JdbcClient db;
    private Memory note;
    private String url;

    @BeforeEach
    void setup() {
        db.sql("INSERT INTO accounts (username,password_hash) VALUES ('alice','unused'),('bob','unused')").update();
        note=service.create("alice",new CreateMemoryRequest("Class","Drawing"));
        url=ROOT+"/"+note.id();
    }

    @Test
    void typeIsPrivateEditableAndIndependentOfContent() throws Exception {
        var path=url+"/purpose";
        var choice="""
                {"value":"custom:艺术","version":0,"revision":0}
                """;
        mvc.perform(put(path).contentType(APPLICATION_JSON).content(choice)).andExpect(status().isForbidden());
        mvc.perform(put(path).with(csrf()).with(user("bob")).contentType(APPLICATION_JSON).content(choice))
                .andExpect(status().isNotFound());
        mvc.perform(get(url+"/related").with(user("bob"))).andExpect(status().isNotFound());
        mvc.perform(put(path).with(csrf()).contentType(APPLICATION_JSON).content(choice.replace("艺术"," ")))
                .andExpect(status().isBadRequest());
        mvc.perform(put(path).with(csrf()).contentType(APPLICATION_JSON).content(choice)).andExpect(status().isNoContent());
        mvc.perform(put(path).with(csrf()).contentType(APPLICATION_JSON).content(choice)).andExpect(status().isConflict());
        mvc.perform(get("/api/v1/purposes").with(user("bob"))).andExpect(jsonPath("$").isEmpty());
        mvc.perform(get("/api/v1/purposes")).andExpect(jsonPath("$[0]").value("custom:艺术"));
        mvc.perform(get(ROOT+"/browse").param("purpose","custom:艺术").param("q","draw").param("type","text"))
                .andExpect(jsonPath("$.notes[0].confirmedPurpose").value(true))
                .andExpect(jsonPath("$.notes[0].revision").value(0));
        mvc.perform(get(ROOT+"/browse").param("purpose","order")).andExpect(jsonPath("$.notes").isEmpty());
        var changed=service.update("alice",note.id(),new CreateMemoryRequest("Class","Collage")).orElseThrow();
        assertEquals("custom:艺术",changed.purpose());
        mvc.perform(put(path).with(csrf()).contentType(APPLICATION_JSON).content("""
                {"value":"auto","version":1,"revision":1}
                """)).andExpect(status().isNoContent());
        assertFalse(service.find("alice",note.id()).orElseThrow().confirmedPurpose());
    }

    @Test
    void timeAndEnabledAreIndependentAndOnlyTheOwnerCanChangeThem() throws Exception {
        String future="""
                {"dueAt":"2099-08-09T15:00:00Z"}
                """;
        mvc.perform(post(url+"/reminders").with(csrf()).contentType(APPLICATION_JSON).content(future.replace("2099","2000")))
                .andExpect(status().isBadRequest());
        mvc.perform(post(url+"/reminders").with(csrf()).with(user("bob")).contentType(APPLICATION_JSON).content(future))
                .andExpect(status().isNotFound());
        mvc.perform(post(url+"/reminders").with(csrf()).contentType(APPLICATION_JSON).content(future))
                .andExpect(status().isCreated());
        String path=AGENDA+"/"+db.sql("SELECT id FROM note_reminders WHERE memory_id=?")
                .param(note.id()).query(Long.class).single();
        mvc.perform(get(AGENDA)).andExpect(jsonPath("$[0].enabled").value(true));
        mvc.perform(get(AGENDA).with(user("bob"))).andExpect(jsonPath("$").isEmpty());
        var off="""
                {"revision":0,"enabled":false}
                """;
        mvc.perform(put(path).with(user("bob")).with(csrf()).contentType(APPLICATION_JSON).content(off))
                .andExpect(status().isNotFound());
        mvc.perform(put(path).with(csrf()).contentType(APPLICATION_JSON).content(off)).andExpect(status().isNoContent());
        mvc.perform(put(path).with(csrf()).contentType(APPLICATION_JSON).content(off)).andExpect(status().isConflict());
        mvc.perform(get(AGENDA)).andExpect(jsonPath("$").isEmpty());
        mvc.perform(get(AGENDA).param("includeOff","true")).andExpect(jsonPath("$[0].enabled").value(false));
        mvc.perform(put(path).with(csrf()).contentType(APPLICATION_JSON).content("""
                {"revision":1,"enabled":true,"dueAt":"2099-08-10T16:00:00Z"}
                """)).andExpect(status().isNoContent());
        mvc.perform(get(AGENDA)).andExpect(jsonPath("$[0].dueAt").value("2099-08-10T16:00:00Z"));
        mvc.perform(delete(path).param("revision","2").with(user("bob")).with(csrf())).andExpect(status().isNotFound());
        assertTrue(service.delete("alice",note.id()));
        mvc.perform(get(AGENDA)).andExpect(jsonPath("$").isEmpty());
    }

    @Test
    void editedTextImmediatelyInvalidatesOnlyDerivedResults() throws Exception {
        db.sql("UPDATE memories SET suggested_purpose='plan', organized_revision=content_revision WHERE id=?")
                .param(note.id()).update();
        db.sql("""
                INSERT INTO note_reminders (owner_name,memory_id,due_at,event_at,source_revision)
                VALUES ('alice',?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,0)
                """).param(note.id()).update();
        mvc.perform(get(AGENDA)).andExpect(jsonPath("$.length()").value(1));
        mvc.perform(get(ROOT+"/browse").param("purpose","plan")).andExpect(jsonPath("$.notes.length()").value(1));
        service.update("alice",note.id(),new CreateMemoryRequest("Canceled","No class"));
        mvc.perform(get(AGENDA)).andExpect(jsonPath("$").isEmpty());
        mvc.perform(get(ROOT+"/browse").param("purpose","plan")).andExpect(jsonPath("$.notes").isEmpty());
    }
}
