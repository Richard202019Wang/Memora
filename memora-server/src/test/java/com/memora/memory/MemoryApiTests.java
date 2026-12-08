package com.memora.memory;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class MemoryApiTests {
    @Autowired
    MockMvc mvc;

    @Test
    void createsAndReadsBilingualMemory() throws Exception {
        var response = mvc.perform(post("/api/v1/memories").contentType(APPLICATION_JSON)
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
    void rejectsBlankContent() throws Exception {
        mvc.perform(post("/api/v1/memories").contentType(APPLICATION_JSON)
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
        var service = new MemoryService();
        for (int i = 1; i <= 21; i++) {
            service.create(new CreateMemoryRequest("Note " + i, "Sample"));
        }
        assertEquals(20, service.recent().size());
        assertEquals(21L, service.recent().getFirst().id());
        assertEquals(2L, service.recent().getLast().id());
        assertEquals("Note 1", service.find(1).orElseThrow().title());
    }
}
