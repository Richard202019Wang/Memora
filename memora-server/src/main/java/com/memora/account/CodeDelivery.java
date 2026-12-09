package com.memora.account;

import jakarta.annotation.PreDestroy;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.mail.MailException;
import org.springframework.stereotype.Service;
import static com.memora.account.RegistrationMail.Purpose;

@Service
class CodeDelivery {
    private final VerificationCodes codes;
    private final RegistrationMail mail;
    private final Accounts accounts;
    private final ExecutorService deliveries = Executors.newVirtualThreadPerTaskExecutor();

    CodeDelivery(VerificationCodes codes, RegistrationMail mail, Accounts accounts) {
        this.codes = codes;
        this.mail = mail;
        this.accounts = accounts;
    }

    @PreDestroy
    void shutdown() { deliveries.shutdown(); }

    ResponseEntity<Void> send(String email, String ip, Purpose purpose, String scope) {
        if (mail.mode().equals("disabled")) return ResponseEntity.status(503).build();
        if (mail.mode().equals("preview") && !email.endsWith("@example.test")) {
            return ResponseEntity.badRequest().build();
        }
        String key = Mailbox.key(email);
        String code = codes.issue(key, ip, scope);
        if (code == null) return ResponseEntity.status(429).build();
        if (purpose == Purpose.RESET) {
            // Keep SMTP latency and account existence out of the public response.
            var account = accounts.byEmail(email);
            if (account == null) codes.consume(key, code, scope);
            else deliveries.execute(() -> deliver(account.email(), key, code, purpose, scope));
            return ResponseEntity.accepted().build();
        }
        return deliver(email, key, code, purpose, scope)
                ? ResponseEntity.accepted().build() : ResponseEntity.status(503).build();
    }

    private boolean deliver(String email, String key, String code, Purpose purpose, String scope) {
        try {
            mail.send(email, code, purpose);
            return true;
        } catch (MailException failed) {
            codes.consume(key, code, scope);
            LoggerFactory.getLogger(CodeDelivery.class).warn("Could not deliver {} email", purpose);
            return false;
        }
    }
}
