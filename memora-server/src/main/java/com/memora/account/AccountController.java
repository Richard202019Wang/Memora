package com.memora.account;

import org.springframework.security.core.Authentication;
import java.util.Map;
import java.util.Locale;
import java.util.Set;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.ResponseEntity;
import static com.memora.account.RegistrationMail.Purpose;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
class AccountController {
    private static final String ADDRESS = "[^\\s@,;<>]+@[^\\s@,;<>]+\\.[^\\s@,;<>]+";
    private final Accounts accounts;
    private final VerificationCodes codes;
    private final RegistrationMail mail;
    private final SocialLogin social;
    private final CodeDelivery delivery;
    private final AccountRecovery recovery;

    AccountController(Accounts accounts, VerificationCodes codes, RegistrationMail mail, SocialLogin social,
                      CodeDelivery delivery, AccountRecovery recovery) {
        this.delivery = delivery;
        this.recovery = recovery;
        this.accounts = accounts;
        this.codes = codes;
        this.mail = mail;
        this.social = social;
    }

    record CodeRequest(@NotBlank @Size(max = 254) @Email @Pattern(regexp = ADDRESS) String email) {}
    record Registration(@NotBlank @Pattern(regexp = "[a-zA-Z0-9._-]{3,40}") String username,
                        @NotBlank @Size(max = 254) @Email @Pattern(regexp = ADDRESS) String email,
                        @NotBlank @Pattern(regexp = "[0-9]{6}") String code,
                        @NotBlank @Size(max = 128) String password) {}
    record GoogleProfile(@NotBlank @Pattern(regexp = "[a-zA-Z0-9._-]{3,40}") String username) {}
    record LinkRequest(@NotBlank @Pattern(regexp = "[0-9]{6}") String code) {}
    record ResetRequest(@NotBlank @Size(max = 254) @Email @Pattern(regexp = ADDRESS) String email,
                        @NotBlank @Pattern(regexp = "[0-9]{6}") String code,
                        @NotBlank @Size(max = 128) String password) {}
    record SessionInfo(String username, boolean needsUsername, boolean needsLink, boolean linkBlocked,
                       String csrfToken, String mailMode, Map<String, String> providers) {}

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<Void> invalidInput() {
        return ResponseEntity.badRequest().build();
    }

    @GetMapping("/session")
    SessionInfo session(Authentication principal, CsrfToken csrf) {
        String username = accounts.username(principal);
        boolean pending = principal != null && username == null;
        var existing = pending ? accounts.byEmail(SocialLogin.googleEmail(principal)) : null;
        return new SessionInfo(username, pending && existing == null, existing != null && existing.externalId() == null,
                existing != null && existing.externalId() != null, csrf.getToken(),
                mail.mode(), social.providers());
    }

    @PostMapping("/google-profile")
    ResponseEntity<Void> chooseUsername(Authentication auth, @Valid @RequestBody GoogleProfile input) {
        if (accounts.username(auth) != null) return ResponseEntity.status(403).build();
        if (!codes.allow("profile:" + SocialLogin.googleKey(auth), 30, 600)) {
            return ResponseEntity.status(429).build();
        }
        if (accounts.byEmail(SocialLogin.googleEmail(auth)) != null) return ResponseEntity.status(409).build();
        try {
            accounts.createGoogleAccount(auth, input.username());
            return ResponseEntity.status(201).build();
        } catch (DuplicateKeyException duplicate) {
            return ResponseEntity.status(409).build();
        }
    }

    @PostMapping("/registration-codes")
    ResponseEntity<Void> requestCode(@Valid @RequestBody CodeRequest input, HttpServletRequest request) {
        return delivery.send(input.email().toLowerCase(Locale.ROOT), request.getRemoteAddr(), Purpose.REGISTER, "register");
    }

    @PostMapping("/reset-codes")
    ResponseEntity<Void> requestReset(@Valid @RequestBody CodeRequest input, HttpServletRequest request) {
        return delivery.send(input.email().toLowerCase(Locale.ROOT), request.getRemoteAddr(), Purpose.RESET, "reset");
    }

    @PostMapping("/password-reset")
    ResponseEntity<Void> reset(@Valid @RequestBody ResetRequest input, HttpServletRequest request) {
        if (!codes.allow("reset:" + request.getRemoteAddr(), 30, 600)) return ResponseEntity.status(429).build();
        String key = Mailbox.key(input.email());
        if (!codes.consume(key, input.code(), "reset")) return ResponseEntity.status(422).build();
        var account = accounts.byEmail(key);
        if (account == null) return ResponseEntity.status(422).build();
        if (weak(input.password(), account.email(), account.username())) return ResponseEntity.badRequest().build();
        return recovery.reset(account, input.password()) ? ResponseEntity.noContent().build() : ResponseEntity.status(422).build();
    }

    @PostMapping("/google-link-codes")
    ResponseEntity<Void> requestLink(Authentication auth, HttpServletRequest request) {
        var account = accounts.byEmail(SocialLogin.googleEmail(auth));
        if (accounts.username(auth) != null || account == null || account.externalId() != null) {
            return ResponseEntity.status(409).build();
        }
        return delivery.send(account.email(), request.getRemoteAddr(), Purpose.LINK, "link:" + SocialLogin.googleKey(auth));
    }

    @PostMapping("/google-link")
    ResponseEntity<Void> link(Authentication auth, @Valid @RequestBody LinkRequest input) {
        String key = Mailbox.key(SocialLogin.googleEmail(auth));
        if (!codes.consume(key, input.code(), "link:" + SocialLogin.googleKey(auth))) {
            return ResponseEntity.status(422).build();
        }
        try {
            if (accounts.username(auth) != null || !accounts.linkGoogle(auth)) return ResponseEntity.status(409).build();
            codes.invalidate(key);
            return ResponseEntity.noContent().build();
        } catch (DuplicateKeyException duplicate) {
            return ResponseEntity.status(409).build();
        }
    }

    private boolean weak(String password, String email, String username) {
        String lower = password.toLowerCase(Locale.ROOT);
        return password.codePointCount(0, password.length()) < 15 || lower.equalsIgnoreCase(email)
                || lower.equalsIgnoreCase(username) || password.codePoints().distinct().count() == 1
                || Set.of("123456789012345", "1234567890123456", "passwordpassword",
                        "qwertyuiopasdfgh", "password12345678").contains(lower);
    }

    @PostMapping("/accounts")
    ResponseEntity<String> register(@Valid @RequestBody Registration input, HttpServletRequest request) {
        String email = input.email().toLowerCase(Locale.ROOT);
        String password = input.password();
        if (weak(password, email, input.username())) return ResponseEntity.badRequest().build();
        if (!codes.allow("register:" + request.getRemoteAddr(), 30, 600)) {
            return ResponseEntity.status(429).build();
        }
        if (!codes.consume(Mailbox.key(email), input.code(), "register")) return ResponseEntity.status(422).build();
        if (accounts.byEmail(email) != null) return ResponseEntity.status(409).body("email_taken");
        try {
            accounts.register(input.username(), email, password);
            return ResponseEntity.status(201).build();
        } catch (DuplicateKeyException duplicate) {
            return ResponseEntity.status(409).build();
        }
    }
}
