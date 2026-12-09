package com.memora.account;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.stereotype.Component;

@Component
class VerificationCodes {
    private record Challenge(byte[] digest, Instant issued, int attempts) {}
    private record Window(Instant until, int count) {}

    private final Map<String, Challenge> codes = new HashMap<>();
    private final Map<String, Window> limits = new HashMap<>();
    private final SecureRandom random = new SecureRandom();
    private final byte[] key = new byte[32];
    private final Clock clock;

    VerificationCodes() { this(Clock.systemUTC()); }

    VerificationCodes(Clock clock) {
        this.clock = clock;
        random.nextBytes(key);
    }

    synchronized boolean allow(String bucket, int maximum, int seconds) {
        Instant now = clock.instant();
        limits.values().removeIf(entry -> !entry.until().isAfter(now));
        Window current = limits.getOrDefault(bucket, new Window(now.plusSeconds(seconds), 0));
        if (current.count() >= maximum) return false;
        limits.put(bucket, new Window(current.until(), current.count() + 1));
        return true;
    }

    synchronized String issue(String email, String address, String purpose) {
        String key = purpose + ":" + email;
        Instant now = clock.instant();
        codes.values().removeIf(code -> !code.issued().plusSeconds(600).isAfter(now));
        if (!allow("cooldown:" + key, 1, 60)) return null;
        if (!allow("ip:" + address, 20, 3600) || !allow("mail:" + email, 5, 3600)) return null;
        String value = String.format(Locale.ROOT, "%06d", random.nextInt(1_000_000));
        codes.put(key, new Challenge(digest(key, value), now, 0));
        return value;
    }

    synchronized boolean consume(String mailbox, String value, String purpose) {
        String email = purpose + ":" + mailbox;
        Challenge challenge = codes.remove(email);
        if (challenge == null || !challenge.issued().plusSeconds(600).isAfter(clock.instant())) return false;
        if (MessageDigest.isEqual(challenge.digest(), digest(email, value))) return true;
        if (challenge.attempts() < 4) {
            codes.put(email, new Challenge(challenge.digest(), challenge.issued(), challenge.attempts() + 1));
        }
        return false;
    }

    synchronized void invalidate(String mailbox) {
        codes.keySet().removeIf(key -> key.endsWith(":" + mailbox));
    }

    private byte[] digest(String email, String value) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return mac.doFinal((email + ":" + value).getBytes(StandardCharsets.UTF_8));
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }
}
