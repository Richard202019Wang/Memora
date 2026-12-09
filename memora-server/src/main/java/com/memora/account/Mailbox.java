package com.memora.account;

import java.util.Locale;

final class Mailbox {
    private Mailbox() {}

    static String key(String address) {
        String lower = address.toLowerCase(Locale.ROOT);
        if (!lower.endsWith("@gmail.com") && !lower.endsWith("@googlemail.com")) return lower;
        String local = lower.split("[+@]", 2)[0].replace(".", "");
        if (local.isEmpty()) return lower;
        return local + "@gmail.com";
    }
}
