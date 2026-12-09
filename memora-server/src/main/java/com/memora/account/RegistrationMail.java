package com.memora.account;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

@Service
class RegistrationMail {
    private final JavaMailSender sender;
    private final String from;
    private final boolean preview;

    RegistrationMail(ObjectProvider<JavaMailSender> senders,
                     @Value("${memora.mail.from:}") String from,
                     @Value("${memora.mail.preview:false}") boolean preview) {
        this.sender = senders.getIfAvailable();
        this.from = from;
        this.preview = preview;
    }

    String mode() {
        if (sender == null || from.isBlank()) return "disabled";
        return preview ? "preview" : "smtp";
    }

    enum Purpose {
        REGISTER("Your Memora verification code", "verify your email address"),
        PASSWORD("Confirm your Memora password update", "set or change your Memora password and sign out other devices"),
        RESET("Reset your Memora password", "set a new Memora password and sign out all devices"),
        LINK("Link Google to your Memora account", "link this Google sign-in to your existing notebook");

        final String subject;
        final String action;
        Purpose(String subject, String action) {
            this.subject = subject;
            this.action = action;
        }
    }

    void send(String email, String code, Purpose purpose) {
        var message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(email);
        message.setSubject(purpose.subject);
        message.setText("""
                Enter this code in Memora to %s:

                %s

                This code expires in 10 minutes. Do not share it with anyone.

                If you didn't request this code, you can ignore this email.
                """.formatted(purpose.action, code));
        sender.send(message);
    }
}
