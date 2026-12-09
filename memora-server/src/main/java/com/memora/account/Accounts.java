package com.memora.account;

import java.util.Locale;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class Accounts {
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
        db.sql("INSERT INTO accounts (username, password_hash, email, email_key, verified_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)")
                .params(username, passwords.encode(password), email, Mailbox.key(email)).update();
    }

    String username(Authentication auth) {
        if (auth == null) return null;
        if (!(auth instanceof OAuth2AuthenticationToken)) return auth.getName();
        return db.sql("SELECT username FROM accounts WHERE external_id = ?")
                .param(SocialLogin.googleKey(auth)).query(String.class).optional().orElse(null);
    }

    public String requireUsername(Authentication auth) {
        String name = username(auth);
        if (name == null) throw new AccessDeniedException("Choose a username first");
        return name;
    }

    @Transactional
    public void createGoogleAccount(Authentication auth, String username) {
        String externalId = SocialLogin.googleKey(auth);
        String email = SocialLogin.googleEmail(auth);
        reserve(username);
        db.sql("INSERT INTO accounts (username, external_id, email, email_key, verified_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)")
                .params(username, externalId, email, Mailbox.key(email)).update();
    }

    record Account(String username, String email, String externalId) {}

    Account byEmail(String email) {
        return db.sql("SELECT username, email, external_id FROM accounts WHERE email_key = ? AND verified_at IS NOT NULL")
                .param(Mailbox.key(email)).query((rs, i) -> new Account(rs.getString(1), rs.getString(2), rs.getString(3)))
                .optional().orElse(null);
    }

    boolean linkGoogle(Authentication auth) {
        return db.sql("UPDATE accounts SET external_id = ? WHERE email_key = ? AND verified_at IS NOT NULL AND external_id IS NULL")
                .params(SocialLogin.googleKey(auth), Mailbox.key(SocialLogin.googleEmail(auth))).update() == 1;
    }

    boolean setPassword(Account account, String password) {
        return db.sql("UPDATE accounts SET password_hash = ? WHERE username = ? AND email_key = ? AND verified_at IS NOT NULL")
                .params(passwords.encode(password), account.username(), Mailbox.key(account.email())).update() == 1;
    }
}
