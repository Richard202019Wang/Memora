package com.memora.account;

import java.util.Locale;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class Accounts {
    private final JdbcClient db;
    private final PasswordEncoder passwords;

    Accounts(JdbcClient db, PasswordEncoder passwords) {
        this.db = db;
        this.passwords = passwords;
    }

    private void reserve(String username) {
        db.sql("INSERT INTO reserved_names (name_key) VALUES (?)")
                .param(username.toLowerCase(Locale.ROOT)).update();
    }

    @Transactional
    public void register(String username, String email, String password) {
        reserve(username);
        db.sql("INSERT INTO accounts (username, password_hash, email, verified_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)")
                .params(username, passwords.encode(password), email).update();
    }

    @Transactional
    public String socialAccount(String externalId) {
        var existing = db.sql("SELECT username FROM accounts WHERE external_id = ?")
                .param(externalId).query(String.class).optional();
        if (existing.isPresent()) return existing.get();
        String username = "user-" + UUID.randomUUID().toString().replace("-", "");
        reserve(username);
        db.sql("INSERT INTO accounts (username, external_id) VALUES (?, ?)")
                .params(username, externalId).update();
        return username;
    }
}
