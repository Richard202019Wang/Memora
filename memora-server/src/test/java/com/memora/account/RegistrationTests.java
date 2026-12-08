package com.memora.account;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "memora.mail.from=memora@example.test")
@AutoConfigureMockMvc
@Transactional
class RegistrationTests {
    @Autowired MockMvc mvc;
    @MockitoBean JavaMailSender mail;

    private String send(String address) throws Exception {
        clearInvocations(mail);
        mvc.perform(post("/api/v1/registration-codes").with(csrf()).contentType(APPLICATION_JSON)
                        .content("{\"email\":\"" + address + "\"}"))
                .andExpect(status().isAccepted());
        var message = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail).send(message.capture());
        var sent = message.getValue();
        assertThat(sent.getTo()).containsExactly(address);
        assertThat(sent.getSubject()).isEqualTo("Your Memora verification code");
        assertThat(sent.getText()).contains("verify your email address", "expires in 10 minutes");
        return sent.getText().lines().filter(line -> line.matches("[0-9]{6}")).findFirst().orElseThrow();
    }

    private void register(String username, String email, String code, int expected) throws Exception {
        mvc.perform(post("/api/v1/accounts").with(csrf()).contentType(APPLICATION_JSON)
                        .content("""
                                {"username":"%s","email":"%s","code":"%s","password":"A long sample phrase"}
                                """.formatted(username, email, code)))
                .andExpect(status().is(expected));
    }

    @Test
    void requiresProofOfEmailAndRejectsCaseVariants() throws Exception {
        String email = "first@example.test";
        String code = send(email);
        register("Alice", "other@example.test", code, 422);
        register("Alice", "First@example.test", code, 201);
        register("Alice", email, code, 422);
        String other = "second@example.test";
        register("ALICE", other, send(other), 409);
    }

    @Test
    void rejectsLegacySignupAndRequestsWithoutCsrf() throws Exception {
        mvc.perform(post("/api/v1/accounts").with(csrf()).contentType(APPLICATION_JSON)
                        .content("""
                                {"username":"Alice","password":"A long sample phrase"}
                                """))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/registration-codes").contentType(APPLICATION_JSON)
                        .content("{\"email\":\"sample@example.test\"}"))
                .andExpect(status().isForbidden());
    }
}
