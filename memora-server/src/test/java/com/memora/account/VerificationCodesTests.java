package com.memora.account;

import java.time.Clock;
import java.time.Instant;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class VerificationCodesTests {
    private final Clock clock = mock(Clock.class);
    private final VerificationCodes codes = new VerificationCodes(clock);
    private final String email = "one@example.test";

    @Test
    void codesAreSingleUseAndBoundToAnAddress() {
        when(clock.instant()).thenReturn(Instant.EPOCH);
        String code = codes.issue(email, "local", "register");
        assertTrue(code.matches("[0-9]{6}"));
        assertNull(codes.issue(email, "local", "register"));
        assertFalse(codes.consume("other@example.test", code, "register"));
        assertTrue(codes.consume(email, code, "register"));
        assertFalse(codes.consume(email, code, "register"));
    }

    @Test
    void expiresAfterTenMinutes() {
        when(clock.instant()).thenReturn(Instant.EPOCH);
        String code = codes.issue(email, "local", "register");
        when(clock.instant()).thenReturn(Instant.EPOCH.plusSeconds(600));
        assertFalse(codes.consume(email, code, "register"));
    }

    @Test
    void invalidatesOnFifthFailure() {
        when(clock.instant()).thenReturn(Instant.EPOCH);
        String code = codes.issue(email, "local", "register");
        for (int i = 0; i < 5; i++) assertFalse(codes.consume(email, "wrong", "register"));
        assertFalse(codes.consume(email, code, "register"));
    }
}
