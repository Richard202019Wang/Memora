package com.memora.memory;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@WithMockUser("alice")
@Transactional
class BoardTests {
    private static final String ROOT = "/api/v1/memories";
    private static final String STAR = "{\"favorite\":true}";
    @Autowired MockMvc mvc;
    @Autowired MemoryService service;
    @Autowired JdbcClient db;

    @BeforeEach
    void createAccounts() {
        db.sql("INSERT INTO accounts (username, password_hash) VALUES ('alice', 'unused'), ('bob', 'unused')").update();
    }

    @Test
    void favoriteIsOwnerOnlyIdempotentAndLeavesContentRevisionAlone() throws Exception {
        var saved = service.create("alice", new CreateMemoryRequest("Afternoon", "Walk"));
        String url = ROOT + "/" + saved.id() + "/favorite";
        mvc.perform(put(url).contentType(APPLICATION_JSON).content(STAR)).andExpect(status().isForbidden());
        mvc.perform(put(url).with(user("bob")).with(csrf()).contentType(APPLICATION_JSON).content(STAR))
                .andExpect(status().isNotFound());
        for (String invalid : new String[]{"{}", "{\"favorite\":null}", "{\"favorite\":1}", "{\"favorite\":\"yes\"}"}) {
            mvc.perform(put(url).with(csrf()).contentType(APPLICATION_JSON).content(invalid))
                    .andExpect(status().isBadRequest());
        }
        assertEquals(saved, service.find("alice", saved.id()).orElseThrow());
        for (int i = 0; i < 2; ++i) {
            mvc.perform(put(url).with(csrf()).contentType(APPLICATION_JSON).content(STAR))
                    .andExpect(status().isNoContent());
        }
        assertEquals(0L, db.sql("SELECT content_revision FROM memories WHERE id=?")
                .param(saved.id()).query(Long.class).single());
        mvc.perform(get(ROOT + "/browse").with(user("bob")).param("type", "favorites"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.notes").isEmpty());
        mvc.perform(get(ROOT + "/browse").param("type", "favorites").param("q", "WALK"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.notes.length()").value(1))
                .andExpect(jsonPath("$.notes[0].id").value(saved.id()))
                .andExpect(jsonPath("$.notes[0].favorite").value(true));
        mvc.perform(put(url).with(csrf()).contentType(APPLICATION_JSON).content("{\"favorite\":false}"))
                .andExpect(status().isNoContent());
        assertEquals(saved, service.find("alice", saved.id()).orElseThrow());
    }

    @Test
    void voiceTranscriptIsPrivateAndKeepsItsOriginAndFavoriteAfterEditing() throws Exception {
        var plain = service.create("alice", new CreateMemoryRequest("Voice", "Same words"));
        var url = mvc.perform(post(ROOT).with(csrf()).contentType(APPLICATION_JSON)
                        .content("""
                                {"title":"Voice","content":"Same words","voice":true}
                                """))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.voice").value(true))
                .andExpect(jsonPath("$.favorite").value(false))
                .andReturn().getResponse().getHeader("Location");
        mvc.perform(put(url + "/favorite").with(csrf()).contentType(APPLICATION_JSON).content(STAR))
                .andExpect(status().isNoContent());
        mvc.perform(put(url).with(csrf()).contentType(APPLICATION_JSON)
                        .content("""
                                {"title":"Update","content":"修正","voice":false,"favorite":false}
                                """))
                .andExpect(status().isOk()).andExpect(jsonPath("$.voice").value(true))
                .andExpect(jsonPath("$.favorite").value(true));
        mvc.perform(get(url)).andExpect(status().isOk())
                .andExpect(jsonPath("$.voice").value(true)).andExpect(jsonPath("$.favorite").value(true));
        mvc.perform(get(ROOT + "/browse").param("type", "voice"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.notes.length()").value(1))
                .andExpect(jsonPath("$.notes[0].content").value("修正"));
        mvc.perform(get(ROOT + "/browse").with(user("bob")).param("type", "voice"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.notes").isEmpty());
        mvc.perform(get(ROOT + "/browse").param("type", "text"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.notes.length()").value(1))
                .andExpect(jsonPath("$.notes[0].id").value(plain.id()))
                .andExpect(jsonPath("$.notes[0].voice").value(false));
    }

    @Test
    void photoCanAccompanyATranscriptAndAppearInBothViews() throws Exception {
        var png = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB), "png", png);
        mvc.perform(multipart(ROOT).file("image", png.toByteArray()).with(csrf())
                        .param("title", "Photo").param("content", "Memo").param("voice", "true"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.voice").value(true))
                .andExpect(jsonPath("$.hasImage").value(true));
        for (String view : new String[]{"voice", "photos"}) {
            mvc.perform(get(ROOT + "/browse").param("type", view))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.notes.length()").value(1))
                    .andExpect(jsonPath("$.notes[0].voice").value(true))
                    .andExpect(jsonPath("$.notes[0].hasImage").value(true));
        }
    }
}
