package com.memora.account;

import org.junit.jupiter.api.Test;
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
        assertThat(params.getFirst("scope")).isEqualTo("openid");
        assertThat(params.getFirst("state")).isNotBlank();
        assertThat(params.getFirst("nonce")).isNotBlank();
        assertThat(java.net.URLDecoder.decode(params.getFirst("redirect_uri"), java.nio.charset.StandardCharsets.UTF_8))
                .isEqualTo("http://127.0.0.1:8080/login/oauth2/code/google");
    }
}
