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
        String code = codes.issue(email, "local");
        assertTrue(code.matches("[0-9]{6}"));
        assertNull(codes.issue(email, "local"));
        assertFalse(codes.consume("other@example.test", code));
        assertTrue(codes.consume(email, code));
        assertFalse(codes.consume(email, code));
    }

    @Test
    void expiresAfterTenMinutes() {
        when(clock.instant()).thenReturn(Instant.EPOCH);
        String code = codes.issue(email, "local");
        when(clock.instant()).thenReturn(Instant.EPOCH.plusSeconds(600));
        assertFalse(codes.consume(email, code));
    }

    @Test
    void invalidatesOnFifthFailure() {
        when(clock.instant()).thenReturn(Instant.EPOCH);
        String code = codes.issue(email, "local");
        for (int i = 0; i < 5; i++) assertFalse(codes.consume(email, "wrong"));
        assertFalse(codes.consume(email, code));
    }
}
