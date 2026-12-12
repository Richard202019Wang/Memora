package com.memora.account;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class PreferenceControllerTests {
    private static final String ENDPOINT = "/api/v1/profile/preferences";
    @Autowired MockMvc mvc;
    @Autowired Accounts accounts;

    private void expectLanguage(String username, String value) throws Exception {
        mvc.perform(get(ENDPOINT).with(user(username)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.answerLanguage").value(value));
    }

    @Test
    void savesExplicitChoicesForTheCurrentAccountOnly() throws Exception {
        accounts.register("Alice", "alice@example.test", "An example passphrase");
        accounts.register("Bob", "bob@example.test", "Another example passphrase");
        expectLanguage("Alice", "auto");
        for (String language : new String[]{"zh", "en", "auto"}) {
            mvc.perform(put(ENDPOINT).with(user("Alice")).with(csrf()).contentType(APPLICATION_JSON)
                            .content("{\"answerLanguage\":\"" + language + "\"}"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.answerLanguage").value(language));
            expectLanguage("Alice", language);
            expectLanguage("Bob", "auto");
        }
    }

    @Test
    void rejectsInvalidValuesWithoutOverwritingThePreference() throws Exception {
        accounts.register("Alice", "alice@example.test", "An example passphrase");
        for (String payload : new String[]{"{}", "{\"answerLanguage\":null}", "{\"answerLanguage\":\"en-US\"}",
                "{\"answerLanguage\":\"english\"}", "{\"answerLanguage\":\"\"}"}) {
            mvc.perform(put(ENDPOINT).with(user("Alice")).with(csrf()).contentType(APPLICATION_JSON).content(payload))
                    .andExpect(status().isBadRequest());
        }
        expectLanguage("Alice", "auto");
    }

    @Test
    void requiresAuthenticationAndCsrf() throws Exception {
        mvc.perform(get(ENDPOINT)).andExpect(status().isUnauthorized());
        mvc.perform(put(ENDPOINT).with(csrf()).contentType(APPLICATION_JSON).content("{\"answerLanguage\":\"zh\"}"))
                .andExpect(status().isUnauthorized());
        mvc.perform(put(ENDPOINT).with(user("Alice")).contentType(APPLICATION_JSON).content("{\"answerLanguage\":\"zh\"}"))
                .andExpect(status().isForbidden());
    }
}
