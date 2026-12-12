package com.memora.account;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/profile/preferences")
class PreferenceController {
    private final Accounts accounts;
    private final JdbcClient db;

    PreferenceController(Accounts accounts, JdbcClient db) {
        this.accounts = accounts;
        this.db = db;
    }

    record Preferences(@NotNull @Pattern(regexp = "auto|en|zh") String answerLanguage) {}

    @GetMapping
    Preferences read(Authentication auth) {
        return new Preferences(db.sql("SELECT answer_language FROM accounts WHERE username = ?")
                .param(accounts.requireUsername(auth)).query(String.class).single());
    }

    @PutMapping
    Preferences update(Authentication auth, @Valid @RequestBody Preferences input) {
        db.sql("UPDATE accounts SET answer_language = ? WHERE username = ?")
                .params(input.answerLanguage(), accounts.requireUsername(auth)).update();
        return input;
    }
}
