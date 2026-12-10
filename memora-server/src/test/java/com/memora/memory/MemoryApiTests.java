package com.memora.memory;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.security.test.context.support.WithAnonymousUser;
import org.springframework.transaction.annotation.Transactional;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.*;
import com.memora.account.Accounts;
import org.springframework.security.core.Authentication;
import org.springframework.mock.web.MockMultipartFile;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@WithMockUser("alice")
@Transactional
class MemoryApiTests {
    @Autowired
    MockMvc mvc;

    @Autowired
    MemoryService service;

    @BeforeEach
    void createAccounts(@Autowired JdbcClient db) {
        db.sql("INSERT INTO accounts (username, password_hash) VALUES ('alice', 'unused'), ('bob', 'unused')").update();
    }

    @Test
    void omittedPhotoFieldsUseTheVisualCaptionAndKeepTheOriginal() {
        var accounts = mock(Accounts.class);
        var user = mock(Authentication.class);
        when(accounts.requireUsername(user)).thenReturn("alice");
        var file = new MockMultipartFile("image", "image.png", "image/png", new byte[]{42});
        var image = new LocalOcr.Image("image/png", new byte[]{42}, "");
        var ocr = mock(LocalOcr.class);
        when(ocr.read(file)).thenReturn(image);
        var vision = mock(PhotoCaptioner.class);
        when(vision.describe(image.bytes(), "zh")).thenReturn(new PhotoCaptioner.Caption("窗边的猫", "Photo: A cat at a window."));
        var controller = new MemoryController(service, accounts, ocr, vision);
        var saved = controller.createWithImage(user, new MemoryController.PhotoFields(null, null), file, "zh").getBody();
        assertEquals("窗边的猫", saved.title());
        assertEquals("", saved.content());
        assertEquals("", saved.recognizedText());
        assertEquals("Photo: A cat at a window.", saved.photoDescription());
        org.junit.jupiter.api.Assertions.assertArrayEquals(image.bytes(), service.original("alice", saved.id()).orElseThrow().bytes());
    }

    @Test
    void createsAndReadsBilingualMemory() throws Exception {
        var response = mvc.perform(post("/api/v1/memories").with(csrf()).contentType(APPLICATION_JSON)
                        .content("""
                                {"title":"  日料  ","content":"Try the sushi 周六见"}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title").value("日料"))
                .andExpect(jsonPath("$.createdAt").exists())
                .andReturn().getResponse();

        mvc.perform(get(response.getHeader("Location")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").value("Try the sushi 周六见"));
        mvc.perform(get("/api/v1/memories"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].title").value("日料"));
    }

    @Test
    void imageOnlyNoteRetainsItsOriginalOnTextEdits() throws Exception {
        var original = new byte[]{1, 2, 3};
        var note = service.create("alice", new CreateMemoryRequest("Photo", ""),
                new LocalOcr.Image("image/png", original, "Tea at 九点"));
        String url = "/api/v1/memories/" + note.id();
        mvc.perform(get(url + "/image")).andExpect(status().isOk())
                .andExpect(content().contentType("image/png")).andExpect(content().bytes(original));
        mvc.perform(get(url + "/image").with(user("bob"))).andExpect(status().isNotFound());
        mvc.perform(put(url).with(csrf()).contentType(APPLICATION_JSON)
                        .content("{\"title\":\"Tea\",\"content\":\"\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.hasImage").value(true))
                .andExpect(jsonPath("$.recognizedText").value("Tea at 九点"));
        mvc.perform(delete(url).with(csrf())).andExpect(status().isNoContent());
        mvc.perform(get(url + "/image")).andExpect(status().isNotFound());
    }

    @Test
    void rejectsInvalidImageWithoutCreatingNote() throws Exception {
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart("/api/v1/memories")
                        .file(new org.springframework.mock.web.MockMultipartFile("image", "fake.png", "image/png", new byte[]{1, 2, 3}))
                        .param("title", "Photo").param("content", "").with(csrf()))
                .andExpect(status().isUnsupportedMediaType());
        assertEquals(0, service.recent("alice").size());
    }

    @Test
    void rejectsBlankContent() throws Exception {
        mvc.perform(post("/api/v1/memories").with(csrf()).contentType(APPLICATION_JSON)
                        .content("""
                                {"title":"Test","content":"  "}
                                """))
                .andExpect(status().isBadRequest());
    }

    @Test
    void returnsNotFoundForUnknownId() throws Exception {
        mvc.perform(get("/api/v1/memories/9999")).andExpect(status().isNotFound());
    }

    @Test
    void returnsNewestTwentyWithoutDeletingOlderNotes() {
        Memory first = service.create("alice", new CreateMemoryRequest("Note 1", "Sample"));
        for (int i = 2; i <= 21; i++) {
            service.create("alice", new CreateMemoryRequest("Note " + i, "Sample"));
        }
        var latest = service.recent("alice");
        assertEquals(20, latest.size());
        assertEquals("Note 21", latest.getFirst().title());
        assertEquals("Note 2", latest.getLast().title());
        assertEquals(first, service.find("alice", first.id()).orElseThrow());
    }

    @Test
    @WithAnonymousUser
    void requiresSignIn() throws Exception {
        mvc.perform(get("/api/v1/memories")).andExpect(status().isUnauthorized());
    }

    @Test
    void rejectsWritesWithoutCsrfToken() throws Exception {
        mvc.perform(post("/api/v1/memories")).andExpect(status().isForbidden());
    }

    @Test
    void otherAccountsCannotReadEditOrDeleteNotes() throws Exception {
        var note = service.create("alice", new CreateMemoryRequest("Private", "Sample"));
        String url = "/api/v1/memories/" + note.id();
        mvc.perform(get("/api/v1/memories").with(user("bob")))
                .andExpect(status().isOk()).andExpect(jsonPath("$").isEmpty());
        mvc.perform(get(url).with(user("bob"))).andExpect(status().isNotFound());
        mvc.perform(put(url).with(user("bob")).with(csrf()).contentType(APPLICATION_JSON)
                        .content("""
                                {"title":"Edited","content":"Updated"}
                                """))
                .andExpect(status().isNotFound());
        mvc.perform(delete(url).with(user("bob")).with(csrf())).andExpect(status().isNotFound());
        assertEquals(note, service.find("alice", note.id()).orElseThrow());
    }
}
