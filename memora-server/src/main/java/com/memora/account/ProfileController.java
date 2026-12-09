package com.memora.account;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/profile")
class ProfileController {
    private final Accounts accounts;
    private final JdbcClient db;
    private final PasswordEncoder passwords;
    private final VerificationCodes codes;
    private final CodeDelivery delivery;
    private final AccountRecovery recovery;

    ProfileController(Accounts accounts, JdbcClient db, PasswordEncoder passwords, VerificationCodes codes,
                      CodeDelivery delivery, AccountRecovery recovery) {
        this.accounts = accounts;
        this.db = db;
        this.passwords = passwords;
        this.codes = codes;
        this.delivery = delivery;
        this.recovery = recovery;
    }

    record Profile(String username, String displayName, String bio, String email, boolean verified,
                   boolean googleLinked, boolean hasPassword, long noteCount) {}
    record Edit(@NotBlank @Size(max = 60) @Pattern(regexp = "[^\\p{Cc}]+") String displayName,
                @Size(max = 240) String bio) {}
    record PasswordUpdate(@Size(max = 128) String currentPassword,
                          @Pattern(regexp = "[0-9]{6}") String code,
                          @NotBlank @Size(max = 128) String password) {}

    @GetMapping
    Profile profile(Authentication auth) {
        return db.sql("""
                SELECT username, COALESCE(display_name, username), COALESCE(bio, ''), email,
                       verified_at IS NOT NULL, external_id IS NOT NULL, password_hash IS NOT NULL,
                       (SELECT COUNT(*) FROM memories WHERE owner_name = accounts.username)
                FROM accounts WHERE username = ?
                """).param(accounts.requireUsername(auth))
                .query((rs, i) -> new Profile(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getBoolean(5), rs.getBoolean(6), rs.getBoolean(7), rs.getLong(8))).single();
    }

    @PutMapping
    ResponseEntity<Void> edit(Authentication auth, @Valid @RequestBody Edit input) {
        db.sql("UPDATE accounts SET display_name = ?, bio = ? WHERE username = ?")
                .params(input.displayName().strip(), input.bio() == null ? "" : input.bio().strip(),
                        accounts.requireUsername(auth)).update();
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/password-codes")
    ResponseEntity<Void> requestCode(Authentication auth, HttpServletRequest request) {
        var profile = profile(auth);
        if (!profile.verified() || profile.email() == null) return ResponseEntity.status(409).build();
        return delivery.send(profile.email(), request.getRemoteAddr(), RegistrationMail.Purpose.PASSWORD,
                "password:" + profile.username());
    }

    @PutMapping("/password")
    ResponseEntity<Void> updatePassword(Authentication auth, @Valid @RequestBody PasswordUpdate input,
                                        HttpServletRequest request) {
        String name = accounts.requireUsername(auth);
        if (!codes.allow("password-attempt:" + name, 10, 600)) return ResponseEntity.status(429).build();
        var account = db.sql("SELECT email, external_id, password_hash, verified_at IS NOT NULL FROM accounts WHERE username = ?")
                .param(name).query((rs, i) -> new Credentials(new Accounts.Account(name, rs.getString(1), rs.getString(2)),
                        rs.getString(3), rs.getBoolean(4))).single();
        String email = account.owner().email();
        if (PasswordPolicy.weak(input.password(), email, name)
                || (input.currentPassword() == null) == (input.code() == null)) return ResponseEntity.badRequest().build();
        if (input.code() != null) {
            if (!account.verified() || email == null ||
                    !codes.consume(Mailbox.key(email), input.code(), "password:" + name)) {
                return ResponseEntity.status(422).build();
            }
        } else if (account.hash() == null || !passwords.matches(input.currentPassword(), account.hash())) {
            return ResponseEntity.status(422).build();
        }
        if (account.hash() != null && passwords.matches(input.password(), account.hash())) {
            return ResponseEntity.status(409).build();
        }
        // A concurrent reset must win over a stale proof of the previous password.
        int updated = db.sql("UPDATE accounts SET password_hash = ? WHERE username = ? AND password_hash IS NOT DISTINCT FROM ?")
                .params(passwords.encode(input.password()), name, account.hash()).update();
        if (updated != 1) return ResponseEntity.status(409).build();
        recovery.revoke(account.owner(), request.getSession().getId());
        request.changeSessionId();
        return ResponseEntity.noContent().build();
    }

    private record Credentials(Accounts.Account owner, String hash, boolean verified) {}
}
