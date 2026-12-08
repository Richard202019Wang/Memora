package com.memora.account;

import java.security.Principal;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
class AccountController {
    private final JdbcClient db;
    private final PasswordEncoder passwords;

    AccountController(JdbcClient db, PasswordEncoder passwords) {
        this.db = db;
        this.passwords = passwords;
    }

    record Registration(@NotBlank @Pattern(regexp = "[a-zA-Z0-9._-]{3,40}") String username,
                        @NotBlank @Size(min = 8, max = 128) String password) {}
    record SessionInfo(String username, String csrfToken) {}

    @GetMapping("/session")
    SessionInfo session(Principal principal, CsrfToken csrf) {
        return new SessionInfo(principal == null ? null : principal.getName(), csrf.getToken());
    }

    @PostMapping("/accounts")
    ResponseEntity<Void> register(@Valid @RequestBody Registration input) {
        try {
            db.sql("INSERT INTO accounts (username, password_hash) VALUES (?, ?)")
                    .params(input.username(), passwords.encode(input.password())).update();
            return ResponseEntity.status(201).build();
        } catch (DuplicateKeyException duplicate) {
            return ResponseEntity.status(409).build();
        }
    }
}
