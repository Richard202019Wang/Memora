package com.memora.connector;

import java.net.URLDecoder;
import java.net.http.HttpRequest;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.*;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.util.UriComponentsBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:youtube;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "memora.youtube.client-id=example","memora.youtube.client-secret=fixture-secret"})
@AutoConfigureMockMvc
@Import(YouTubeTests.Fixtures.class)
class YouTubeTests {
    static final String API = "/api/v1/youtube";
    @TempDir static Path keys;
    @DynamicPropertySource static void config(DynamicPropertyRegistry registry) {
        registry.add("memora.youtube.keys", () -> keys.toString());
    }
    @TestConfiguration
    static class Fixtures {
        @Bean @Primary FixtureApi fixture(Environment env, ObjectMapper json) { return new FixtureApi(env,json); }
    }

    static class FixtureApi extends YouTubeApi {
        final ObjectMapper json;
        final AtomicInteger tokens = new AtomicInteger();
        volatile String mode = "";
        volatile boolean revoked;
        FixtureApi(Environment env, ObjectMapper json) { super(env,json); this.json=json; }
        @Override JsonNode send(HttpRequest.Builder builder) {
            var req = builder.build();
            String url = req.uri().toString();
            if (url.endsWith("/revoke")) { revoked = true; return json.createObjectNode(); }
            if (url.endsWith("/token")) {
                tokens.incrementAndGet();
                if (Set.of("login","network").contains(mode)) throw new Failure(mode);
                return json.createObjectNode().put("access_token","access-xyz").put("refresh_token","refresh-xyz")
                        .put("scope",SCOPE);
            }
            assertEquals("Bearer access-xyz",req.headers().firstValue("Authorization").orElseThrow());
            if (url.contains("/playlists?")) {
                assertTrue(url.contains("mine=true"));
                return json.readTree("{\"items\":[{\"id\":\"PLmine\",\"snippet\":{\"title\":\"Saved\"}}]}");
            }
            assertTrue(url.contains("playlistId=PLmine"));
            if (!url.contains("pageToken=")) return json.readTree("""
                    {"nextPageToken":"more","items":[
                      {"id":"item1","snippet":{"resourceId":{"videoId":"abcdefghijk"},"title":"First","description":"测试","videoOwnerChannelTitle":"Channel"}},
                      {"id":"item2","snippet":{"title":"Deleted video"}}]}
                    """);
            if (mode.equals("quota")) throw new Failure("quota");
            if (mode.equals("repeat")) return json.readTree("{\"items\":[],\"nextPageToken\":\"more\"}");
            return json.readTree("""
                    {"items":[{"id":"item3","snippet":{"resourceId":{"videoId":"abcdefghijk"},"title":"First","videoOwnerChannelTitle":"Channel"}},
                    {"id":"item4","snippet":{"resourceId":{"videoId":"0123456789_"},"title":"Second","videoOwnerChannelTitle":"Channel"}}]}
                    """);
        }
    }

    @Autowired JdbcClient db;
    @Autowired MockMvc mvc;
    @Autowired FixtureApi api;
    @Autowired YouTubeLibrary library;
    @Autowired SyncHistory history;
    @Autowired ObjectMapper json;

    YouTubeLibrary.View ready() throws Exception { return ready(library); }

    YouTubeLibrary.View ready(YouTubeLibrary source) throws Exception {
        for (int i=0;i<250;i++) {
            var state=source.view("alice","",0);
            if (!state.syncing()) return state;
            Thread.sleep(20);
        }
        throw new AssertionError("Worker did not finish");
    }

    @Test void translateGoogleErrorsWithoutLeakingPayloads() {
        var quota = json.readTree("""
                {"error":{"errors":[{"reason":"quotaExceeded"}],"message":"sensitive"}}
                """);
        assertEquals("quota",assertThrows(YouTubeApi.Failure.class,() -> YouTubeApi.checkResponse(403,quota)).getMessage());
        assertEquals("network",assertThrows(YouTubeApi.Failure.class,() -> YouTubeApi.checkResponse(503,quota)).getMessage());
        var expired = json.createObjectNode().put("error","invalid_grant");
        assertEquals("login",assertThrows(YouTubeApi.Failure.class,() -> YouTubeApi.checkResponse(400,expired)).getMessage());
    }

    @Test void readOnlySessionBoundGrantAndPlaylistLifecycle() throws Exception {
        db.sql("INSERT INTO accounts(username,password_hash) VALUES ('alice','unused'),('bob','unused')").update();
        var session = new MockHttpSession();
        mvc.perform(get(API)).andExpect(status().isUnauthorized());
        mvc.perform(post(API+"/authorize?consent=true").with(user("alice"))).andExpect(status().isForbidden());
        var auth = mvc.perform(post(API+"/authorize?consent=true").session(session).with(user("alice")).with(csrf()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertFalse(auth.contains("fixture-secret"));
        var query = UriComponentsBuilder.fromUriString(json.readTree(auth).get("url").asString()).build().getQueryParams();
        assertEquals(YouTubeApi.SCOPE,URLDecoder.decode(query.getFirst("scope"),StandardCharsets.UTF_8));
        assertEquals(YouTubeApi.CALLBACK,URLDecoder.decode(query.getFirst("redirect_uri"),StandardCharsets.UTF_8));
        assertEquals("S256",query.getFirst("code_challenge_method"));
        assertEquals("offline",query.getFirst("access_type"));
        String state = query.getFirst("state");
        mvc.perform(get(API+"/callback").param("code","fixture").param("state",state).with(user("bob")))
                .andExpect(redirectedUrl("/?youtube=expired#youtube"));
        mvc.perform(get(API+"/callback").session(session).param("state","invalid").with(user("alice")))
                .andExpect(redirectedUrl("/?youtube=expired#youtube"));
        assertEquals(0,api.tokens.get());
        mvc.perform(get(API+"/callback").session(session).param("code","fixture").param("state",state).with(user("alice")))
                .andExpect(redirectedUrl("/#youtube"));
        mvc.perform(get(API+"/callback").session(session).param("code","fixture").param("state",state).with(user("alice")))
                .andExpect(redirectedUrl("/?youtube=expired#youtube"));
        assertEquals(1,ready().playlists().size());
        assertFalse(db.sql("SELECT credential FROM youtube_grants").query(String.class).single().contains("refresh-xyz"));
        assertFalse(library.view("bob","",0).connected());
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->library.select("alice","WL",30));
        mvc.perform(put(API).with(user("alice")).with(csrf()).contentType(APPLICATION_JSON)
                .content("{\"playlist\":\"PLmine\",\"minutes\":30}")).andExpect(status().isOk());
        var complete = ready();
        assertEquals(2,complete.total());
        assertEquals(1,complete.unavailable());
        assertEquals(1,library.view("alice","测试",0).matches());
        assertEquals(1,library.view("alice","",1).videos().size());
        assertFalse(mvc.perform(get(API).with(user("alice"))).andReturn().getResponse().getContentAsString().contains("-xyz"));
        assertEquals(0,db.sql("SELECT COUNT(*) FROM memories").query(Integer.class).single());
        assertEquals("manual",complete.activity().history().getFirst().trigger());
        assertEquals(1,complete.activity().history().size());
        assertEquals(1800,java.time.Duration.between(complete.activity().history().getFirst().at(),
                complete.activity().nextSync()).toSeconds());
        assertNull(library.view("bob","",0).activity());
        api.mode="quota";
        library.sync("alice");
        assertEquals("quota",ready().problem());
        assertEquals(2,ready().total());
        var quota = ready().activity();
        assertEquals(quota.history().getFirst().at().plusSeconds(86400),quota.nextSync());
        api.mode="repeat";
        library.sync("alice");
        assertEquals("partial",ready().problem());
        assertEquals(complete.synced(),ready().synced());
        assertTrue(ready().activity().retrying());
        api.mode="network";
        library.select("alice","PLmine",1440);
        var failed = ready();
        assertEquals(2,failed.total());
        assertEquals("network",failed.problem());
        assertEquals(failed.activity().history().getFirst().at().plusSeconds(300),failed.activity().nextSync());
        int before = api.tokens.get();
        var offline = new YouTubeLibrary(db,api,history,keys.toString());
        try {
            offline.scheduled();
            assertEquals("network",ready(offline).problem());
            assertEquals(before,api.tokens.get());
            api.mode="";
            db.sql("UPDATE sync_history SET finished_at=? WHERE outcome='network'")
                    .param(java.time.OffsetDateTime.now().minusMinutes(6)).update();
            offline.scheduled();
            var recovered = ready(offline);
            assertEquals("retry",recovered.activity().history().getFirst().trigger());
            assertEquals(2,recovered.total());
            assertFalse(recovered.activity().retrying());
            db.sql("UPDATE sync_history SET finished_at=? WHERE owner_name='alice'")
                    .param(java.time.OffsetDateTime.now().minusDays(2)).update();
            offline.scheduled();
            var daily = ready(offline).activity();
            assertEquals("automatic",daily.history().getFirst().trigger());
            assertEquals(daily.history().getFirst().at().plusSeconds(86400),daily.nextSync());
        } finally { offline.stop(); }
        api.mode="";
        library.sync("alice");
        assertEquals(2,ready().total());
        int count = api.tokens.get();
        library.scheduled();
        assertEquals(count,api.tokens.get());
        var restart = new YouTubeLibrary(db,api,history,keys.toString());
        try {
            assertEquals(0,restart.view("alice","",0).total());
            restart.scheduled();
            assertEquals(2,ready(restart).total());
            assertEquals(count + 1,api.tokens.get());
            assertEquals("restore",ready(restart).activity().history().getFirst().trigger());
            restart.select("alice","PLmine",0);
            assertEquals(0,ready(restart).minutes());
        } finally { restart.stop(); }
        var manual = new YouTubeLibrary(db,api,history,keys.toString());
        try {
            manual.scheduled();
            assertFalse(manual.view("alice","",0).syncing());
            assertEquals(0,ready(manual).total());
        } finally { manual.stop(); }
        api.mode="login";
        library.sync("alice");
        assertEquals("login",ready().problem());
        assertNull(ready().activity().nextSync());
        assertEquals(0,ready().total());
        mvc.perform(delete(API).with(user("alice")).with(csrf())).andExpect(status().isOk());
        assertTrue(api.revoked);
        assertTrue(history.recent("alice","youtube").isEmpty());
        assertFalse(library.view("alice","",0).connected());
        try (var files = java.nio.file.Files.list(keys)) { assertEquals(0,files.count()); }
    }
}
