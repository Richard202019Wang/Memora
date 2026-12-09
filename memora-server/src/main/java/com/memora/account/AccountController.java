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
import org.springframework.mail.MailException;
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

    AccountController(Accounts accounts, VerificationCodes codes, RegistrationMail mail, SocialLogin social) {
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
    record SessionInfo(String username, boolean needsUsername, String csrfToken, String mailMode, Map<String, String> providers) {}

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<Void> invalidInput() {
        return ResponseEntity.badRequest().build();
    }

    @GetMapping("/session")
    SessionInfo session(Authentication principal, CsrfToken csrf) {
        String username = accounts.username(principal);
        return new SessionInfo(username, principal != null && username == null, csrf.getToken(),
                mail.mode(), social.providers());
    }

    @PostMapping("/google-profile")
    ResponseEntity<Void> chooseUsername(Authentication auth, @Valid @RequestBody GoogleProfile input) {
        if (accounts.username(auth) != null) return ResponseEntity.status(403).build();
        if (!codes.allow("profile:" + SocialLogin.googleKey(auth), 30, 600)) {
            return ResponseEntity.status(429).build();
        }
        try {
            accounts.createGoogleAccount(auth, input.username());
            return ResponseEntity.status(201).build();
        } catch (DuplicateKeyException duplicate) {
            return ResponseEntity.status(409).build();
        }
    }

    @PostMapping("/registration-codes")
    ResponseEntity<Void> requestCode(@Valid @RequestBody CodeRequest input, HttpServletRequest request) {
        if (mail.mode().equals("disabled")) return ResponseEntity.status(503).build();
        String email = input.email().toLowerCase(Locale.ROOT);
        if (mail.mode().equals("preview") && !email.endsWith("@example.test")) {
            return ResponseEntity.badRequest().build();
        }
        String code = codes.issue(email, request.getRemoteAddr());
        if (code == null) return ResponseEntity.status(429).build();
        try {
            mail.send(email, code);
            return ResponseEntity.accepted().build();
        } catch (MailException failed) {
            codes.consume(email, code);
            return ResponseEntity.status(503).build();
        }
    }

    @PostMapping("/accounts")
    ResponseEntity<Void> register(@Valid @RequestBody Registration input, HttpServletRequest request) {
        String email = input.email().toLowerCase(Locale.ROOT);
        String password = input.password();
        String lower = password.toLowerCase(Locale.ROOT);
        if (password.codePointCount(0, password.length()) < 15 || lower.equals(email)
                || lower.equalsIgnoreCase(input.username()) || password.codePoints().distinct().count() == 1
                || Set.of("123456789012345", "1234567890123456", "passwordpassword",
                        "qwertyuiopasdfgh", "password12345678").contains(lower)) {
            return ResponseEntity.badRequest().build();
        }
        if (!codes.allow("register:" + request.getRemoteAddr(), 30, 600)) {
            return ResponseEntity.status(429).build();
        }
        if (!codes.consume(email, input.code())) return ResponseEntity.status(422).build();
        try {
            accounts.register(input.username(), email, password);
            return ResponseEntity.status(201).build();
        } catch (DuplicateKeyException duplicate) {
            return ResponseEntity.status(409).build();
        }
    }
}
