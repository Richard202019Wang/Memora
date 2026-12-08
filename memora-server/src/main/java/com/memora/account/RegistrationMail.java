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

    void send(String email, String code) {
        var message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(email);
        message.setSubject("Your Memora verification code");
        message.setText("""
                Enter this code in Memora to verify your email address:

                %s

                This code expires in 10 minutes. Do not share it with anyone.

                If you didn't request this code, you can ignore this email.
                """.formatted(code));
        sender.send(message);
    }
}
