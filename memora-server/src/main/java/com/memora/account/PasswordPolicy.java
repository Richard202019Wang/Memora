package com.memora.account;

import java.util.Locale;
import java.util.Set;

final class PasswordPolicy {
    private PasswordPolicy() {}

    static boolean weak(String password, String email, String username) {
        String lower = password.toLowerCase(Locale.ROOT);
        return password.codePointCount(0, password.length()) < 15 || lower.equalsIgnoreCase(email) || lower.isBlank()
                || lower.equalsIgnoreCase(username) || password.codePoints().distinct().count() == 1
                || Set.of("123456789012345", "1234567890123456", "passwordpassword",
                        "qwertyuiopasdfgh", "password12345678").contains(lower);
    }
}
