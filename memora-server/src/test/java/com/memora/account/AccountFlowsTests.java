package com.memora.account;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "memora.mail.from=memora@example.test")
@AutoConfigureMockMvc
@Transactional
class AccountFlowsTests {
    @Autowired MockMvc mvc;
    @Autowired Accounts accounts;
    @MockitoBean JavaMailSender mail;

    private RequestPostProcessor google(String sub, String email, boolean verified) {
        var id = OidcIdToken.withTokenValue("test").issuer("https://accounts.google.com").subject(sub)
                .claim("email", email).claim("email_verified", verified).build();
        var user = new DefaultOidcUser(List.of(), id);
        return authentication(new OAuth2AuthenticationToken(user, user.getAuthorities(), "google"));
    }

    private String code(String subject, String email) {
        var message = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail, timeout(2000)).send(message.capture());
        var sent = message.getValue();
        assertThat(sent.getSubject()).contains(subject);
        assertThat(sent.getTo()).containsExactly(email);
        clearInvocations(mail);
        return sent.getText().lines().filter(line -> line.matches("[0-9]{6}")).findFirst().orElseThrow();
    }

    private void submit(String path, RequestPostProcessor identity, String body, int expected) throws Exception {
        mvc.perform(post("/api/v1/" + path).with(identity).with(csrf()).contentType("application/json").content(body))
                .andExpect(status().is(expected));
    }

    @Test
    void existingNotebookRequiresProofBoundToTheSpecificGoogleIdentity() throws Exception {
        String email = "r.ichard+notes@gmail.com";
        accounts.register("Original", email, "A private test passphrase");
        var first = google("first", "Richard@gmail.com", true);
        var other = google("other", "richard@googlemail.com", true);
        mvc.perform(get("/api/v1/session").with(first)).andExpect(jsonPath("$.needsLink").value(true))
                .andExpect(jsonPath("$.needsUsername").value(false));
        submit("google-profile", first, "{\"username\":\"Duplicate\"}", 409);
        submit("google-link-codes", first, "{}", 202);
        String body = "{\"code\":\"" + code("Link Google", email) + "\"}";
        submit("google-link", other, body, 422);
        submit("google-link", first, body, 204);
        submit("google-link", first, body, 422);
        mvc.perform(get("/api/v1/session").with(first)).andExpect(jsonPath("$.username").value("Original"));
        mvc.perform(get("/api/v1/session").with(other)).andExpect(jsonPath("$.linkBlocked").value(true));
        submit("google-link-codes", other, "{}", 409);
        mvc.perform(get("/api/v1/memories").with(other)).andExpect(status().isForbidden());
    }

    @Test
    void googleFirstReservesEmailAndAllowsSettingAPassword() throws Exception {
        String email = "holder@gmail.com";
        var google = google("holder", email, true);
        submit("google-profile", google, "{\"username\":\"Holder\"}", 201);
        submit("registration-codes", anonymous(), "{\"email\":\"h.older+test@gmail.com\"}", 202);
        String registration = code("verification", "h.older+test@gmail.com");
        submit("accounts", anonymous(), """
                {"username":"Other","email":"holder@gmail.com","password":"A different long password","code":"%s"}
                """.formatted(registration), 409);
        submit("reset-codes", anonymous(), "{\"email\":\"HOLDER@gmail.com\"}", 202);
        String resetCode = code("Reset", email);
        String body = "{\"email\":\"holder@gmail.com\",\"password\":\"A new private passphrase\",\"code\":\"" + resetCode + "\"}";
        submit("password-reset", anonymous(), body, 204);
        submit("password-reset", anonymous(), body, 422);
        mvc.perform(post("/api/v1/login").with(csrf()).param("username", "H.older+work@gmail.com")
                .param("password", "A new private passphrase")).andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/session").with(google)).andExpect(jsonPath("$.username").value("Holder"));
    }

    @Test
    void resetRejectsRegistrationCodeAndSignsOutOtherSessions() throws Exception {
        String email = "reset@example.test";
        String body = "{\"email\":\"" + email + "\"}";
        accounts.register("Before", email, "A private test passphrase");
        var session = (MockHttpSession) mvc.perform(post("/api/v1/login").with(csrf()).param("username", "Before")
                .param("password", "A private test passphrase")).andExpect(status().isNoContent())
                .andReturn().getRequest().getSession();
        submit("registration-codes", anonymous(), body, 202);
        String template = "{\"email\":\"reset@example.test\",\"password\":\"A replacement private passphrase\",\"code\":\"%s\"}";
        submit("password-reset", anonymous(), template.formatted(code("verification", email)), 422);
        submit("reset-codes", anonymous(), body, 202);
        submit("password-reset", anonymous(), template.formatted(code("Reset", email)), 204);
        mvc.perform(get("/api/v1/memories").session(session)).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/login").with(csrf()).param("username", "Before")
                .param("password", "A private test passphrase")).andExpect(status().isUnauthorized());
    }

    @Test
    void unknownEmailAndUnverifiedGoogleCannotClaimAnAccount() throws Exception {
        submit("reset-codes", anonymous(), "{\"email\":\"unknown@example.test\"}", 202);
        verifyNoInteractions(mail);
        submit("google-profile", google("bad", "unknown@example.test", false), "{\"username\":\"Invalid\"}", 403);
        submit("google-link-codes", google("bad", "unknown@example.test", false), "{}", 403);
        mvc.perform(post("/api/v1/password-reset").contentType("application/json").content("{}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void googleProfileSetsLocalPasswordByVerifiedCodeOnly() throws Exception {
        String email = "profile@example.test";
        var first = google("profile", email, true);
        String path = "/api/v1/profile";
        mvc.perform(get(path).with(first)).andExpect(status().isForbidden());
        submit("google-profile", first, "{\"username\":\"Owner\"}", 201);
        mvc.perform(get(path).with(first)).andExpect(jsonPath("$.googleLinked").value(true))
                .andExpect(jsonPath("$.hasPassword").value(false)).andExpect(jsonPath("$.verified").value(true))
                .andExpect(jsonPath("$.email").value(email)).andExpect(jsonPath("$.externalId").doesNotExist());
        mvc.perform(put(path + "/password").with(first).with(csrf()).contentType("application/json")
                .content("{\"password\":\"My first long passphrase\"}")).andExpect(status().isBadRequest());
        submit("profile/password-codes", first, "{\"email\":\"attacker@example.test\"}", 202);
        String otp = code("Confirm your Memora password", email);
        String body = "{\"password\":\"My first long passphrase\",\"code\":\"" + otp + "\"}";
        mvc.perform(put(path + "/password").with(first).with(csrf()).contentType("application/json").content(body))
                .andExpect(status().isNoContent());
        mvc.perform(put(path + "/password").with(first).with(csrf()).contentType("application/json").content(body))
                .andExpect(status().isUnprocessableEntity());
        mvc.perform(get(path).with(first)).andExpect(jsonPath("$.hasPassword").value(true))
                .andExpect(jsonPath("$.googleLinked").value(true));
        mvc.perform(post("/api/v1/login").with(csrf()).param("username", email)
                .param("password", "My first long passphrase")).andExpect(status().isNoContent());
    }

    @Test
    void profileEditsArePrivateAndKeepNotebookOwnership() throws Exception {
        accounts.register("Writer", "writer@example.test", "A memorable passphrase");
        accounts.register("Reader", "reader@example.test", "Another memorable passphrase");
        String path = "/api/v1/profile";
        mvc.perform(get(path)).andExpect(status().isUnauthorized());
        submit("memories", user("Writer"), "{\"title\":\"Note\",\"content\":\"Private\"}", 201);
        String edit = "{\"displayName\":\"小林\",\"bio\":\"Coffee and books\",\"username\":\"Reader\"}";
        mvc.perform(put(path).with(user("Writer")).contentType("application/json").content(edit))
                .andExpect(status().isForbidden());
        mvc.perform(put(path).with(user("Writer")).with(csrf()).contentType("application/json").content(edit))
                .andExpect(status().isNoContent());
        mvc.perform(get(path).with(user("Writer"))).andExpect(jsonPath("$.displayName").value("小林"))
                .andExpect(jsonPath("$.username").value("Writer")).andExpect(jsonPath("$.bio").value("Coffee and books"))
                .andExpect(jsonPath("$.noteCount").value(1)).andExpect(jsonPath("$.passwordHash").doesNotExist());
        mvc.perform(get(path).with(user("Reader"))).andExpect(jsonPath("$.displayName").value("Reader"))
                .andExpect(jsonPath("$.noteCount").value(0)).andExpect(jsonPath("$.bio").value(""));
    }

    @Test
    void changingPasswordRetainsThisSessionAndRevokesOtherDevices() throws Exception {
        String original = "Original password for this test";
        accounts.register("ChangeMe", "change@example.test", original);
        var current = loginSession("ChangeMe", original);
        var second = loginSession("ChangeMe", original);
        String path = "/api/v1/profile/password";
        String body = "{\"currentPassword\":\"%s\",\"password\":\"A revised long passphrase\"}";
        mvc.perform(put(path).session(current).with(csrf()).contentType("application/json").content(body.formatted("wrong")))
                .andExpect(status().isUnprocessableEntity());
        mvc.perform(put(path).session(current).with(csrf()).contentType("application/json").content(body.formatted(original)))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/profile").session(current)).andExpect(status().isOk());
        mvc.perform(get("/api/v1/profile").session(second)).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/login").with(csrf()).param("username", "ChangeMe")
                .param("password", original)).andExpect(status().isUnauthorized());
        loginSession("ChangeMe", "A revised long passphrase");
    }

    private MockHttpSession loginSession(String name, String password) throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/v1/login").with(csrf()).param("username", name)
                .param("password", password)).andExpect(status().isNoContent()).andReturn().getRequest().getSession();
    }
}
