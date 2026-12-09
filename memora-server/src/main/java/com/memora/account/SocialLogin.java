package com.memora.account;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Map;
import java.util.Locale;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserService;

import org.springframework.core.env.Environment;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.oauth2.client.CommonOAuth2Provider;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Component;

@Component
class SocialLogin {
    private final String clientId;
    private final String clientSecret;

    SocialLogin(Environment env) {
        clientId = env.getProperty("memora.google.client-id", "");
        clientSecret = env.getProperty("memora.google.client-secret", "");
    }

    Map<String, String> providers() {
        if (clientId.isBlank() || clientSecret.isBlank()) return Map.of();
        return Map.of("google", "/oauth2/authorization/google");
    }

    void configure(HttpSecurity http) throws Exception {
        if (providers().isEmpty()) return;
        var google = CommonOAuth2Provider.GOOGLE.getBuilder("google")
                .clientId(clientId).clientSecret(clientSecret)
                .redirectUri("http://127.0.0.1:8080/login/oauth2/code/google")
                .scope("openid", "email").build();
        var users = new OidcUserService();
        http.oauth2Login(login -> login.clientRegistrationRepository(new InMemoryClientRegistrationRepository(google))
                .userInfoEndpoint(info -> info.oidcUserService(request -> {
                    var user = users.loadUser(request);
                    if (!verified(user)) throw new OAuth2AuthenticationException("email_not_verified");
                    return user;
                }))
                .defaultSuccessUrl("/", true).failureUrl("/?login=failed"));
    }

    private static boolean verified(OidcUser user) {
        var token = user.getIdToken();
        return Boolean.TRUE.equals(token.getEmailVerified()) && token.getEmail() != null
                && token.getEmail().length() <= 254 && token.getEmail().matches("[^\\s@]+@[^\\s@]+[.][^\\s@]+");
    }

    static String googleEmail(Authentication auth) {
        if (!(auth instanceof OAuth2AuthenticationToken token)
                || !"google".equals(token.getAuthorizedClientRegistrationId())
                || !(token.getPrincipal() instanceof OidcUser user) || !verified(user)) {
            throw new AccessDeniedException("A verified Google email is required");
        }
        return user.getIdToken().getEmail().toLowerCase(Locale.ROOT);
    }

    static String googleKey(Authentication auth) {
        if (!(auth instanceof OAuth2AuthenticationToken token)
                || !"google".equals(token.getAuthorizedClientRegistrationId())
                || !(token.getPrincipal() instanceof OidcUser user)) {
            throw new AccessDeniedException("Google sign-in required");
        }
        return googleKey(user);
    }

    static String googleKey(OidcUser user) {
        try {
            String identity = "https://accounts.google.com\n" + user.getIdToken().getSubject();
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(identity.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
