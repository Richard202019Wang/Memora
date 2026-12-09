package com.memora.account;

import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import java.util.List;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.util.UriComponentsBuilder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "memora.google.client-id=demo.apps.googleusercontent.com",
        "memora.google.client-secret=local-test-only"
})
@AutoConfigureMockMvc
class GoogleLoginTests {
    @Autowired MockMvc mvc;

    @Test
    void exposesOnlyConfiguredProvidersAndStartsGoogleOidc() throws Exception {
        mvc.perform(get("/api/v1/session")).andExpect(status().isOk())
                .andExpect(jsonPath("$.providers.google").value("/oauth2/authorization/google"))
                .andExpect(jsonPath("$.providers.apple").doesNotExist())
                .andExpect(jsonPath("$.providers.wechat").doesNotExist());
        String location = mvc.perform(get("/oauth2/authorization/google"))
                .andExpect(status().isFound()).andReturn().getResponse().getRedirectedUrl();
        assertThat(location).doesNotContain("local-test-only", "direct_sign_in");
        var uri = UriComponentsBuilder.fromUriString(location).build(true);
        assertThat(uri.getHost()).isEqualTo("accounts.google.com");
        var params = uri.getQueryParams();
        assertThat(java.net.URLDecoder.decode(params.getFirst("scope"), java.nio.charset.StandardCharsets.UTF_8).split(" ")).containsExactlyInAnyOrder("openid", "email");
        assertThat(params.getFirst("state")).isNotBlank();
        assertThat(params.getFirst("nonce")).isNotBlank();
        assertThat(java.net.URLDecoder.decode(params.getFirst("redirect_uri"), java.nio.charset.StandardCharsets.UTF_8))
                .isEqualTo("http://127.0.0.1:8080/login/oauth2/code/google");
    }

    private OAuth2AuthenticationToken google(String subject) {
        var id = OidcIdToken.withTokenValue("test").issuer("https://accounts.google.com").subject(subject).claim("email", subject + "-google@example.test").claim("email_verified", true).build();
        var principal = new DefaultOidcUser(List.of(), id);
        return new OAuth2AuthenticationToken(principal, principal.getAuthorities(), "google");
    }

    @Test
    @Transactional
    void requiresUniqueNameOnceAndKeepsNotesPrivate(@Autowired Accounts accounts) throws Exception {
        accounts.register("Alice", "alice@example.test", "Test passphrase here");
        var first = google("Alice");
        String path = "/api/v1/google-profile";
        mvc.perform(get("/api/v1/session").with(authentication(first)))
                .andExpect(jsonPath("$.needsUsername").value(true));
        mvc.perform(get("/api/v1/memories").with(authentication(first))).andExpect(status().isForbidden());
        mvc.perform(post(path).with(authentication(first)).with(csrf()).contentType("application/json")
                .content("{\"username\":\"ALICE\"}")).andExpect(status().isConflict());
        mvc.perform(post(path).with(authentication(first)).with(csrf()).contentType("application/json")
                .content("{\"username\":\"Richard\"}")).andExpect(status().isCreated());
        mvc.perform(post("/api/v1/memories").with(authentication(first)).with(csrf()).contentType("application/json")
                .content("{\"title\":\"Private\",\"content\":\"Notes\"}")).andExpect(status().isCreated());
        mvc.perform(get("/api/v1/session").with(authentication(google("Alice"))))
                .andExpect(jsonPath("$.needsUsername").value(false)).andExpect(jsonPath("$.username").value("Richard"));
        mvc.perform(get("/api/v1/memories").with(authentication(google("Alice"))))
                .andExpect(jsonPath("$[0].title").value("Private"));
        mvc.perform(get("/api/v1/memories").with(user("Alice"))).andExpect(jsonPath("$").isEmpty());
        mvc.perform(post(path).with(authentication(first)).with(csrf()).contentType("application/json")
                .content("{\"username\":\"Renamed\"}")).andExpect(status().isForbidden());
        mvc.perform(post(path).with(authentication(google("second"))).with(csrf()).contentType("application/json")
                .content("{\"username\":\"richard\"}")).andExpect(status().isConflict());
    }

    @Test
    void rejectsInvalidOrUnauthorizedClaims() throws Exception {
        String path = "/api/v1/google-profile";
        mvc.perform(post(path).with(authentication(google("new"))).with(csrf()).contentType("application/json")
                .content("{\"username\":\"x\"}")).andExpect(status().isBadRequest());
        mvc.perform(post(path).with(user("alice")).with(csrf()).contentType("application/json")
                .content("{\"username\":\"Name\"}")).andExpect(status().isForbidden());
        mvc.perform(post(path).with(authentication(google("new"))).contentType("application/json")
                .content("{\"username\":\"Name\"}")).andExpect(status().isForbidden());
    }
}
