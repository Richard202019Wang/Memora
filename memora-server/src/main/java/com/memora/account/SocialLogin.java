package com.memora.account;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.core.env.Environment;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserService;
import org.springframework.security.oauth2.client.registration.*;
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.stereotype.Component;

@Component
class SocialLogin {
    private final Map<String, String> targets = new LinkedHashMap<>();
    private final Accounts accounts;
    private final Environment env;

    SocialLogin(Accounts accounts, Environment env) {
        this.accounts = accounts;
        this.env = env;
        for (String provider : List.of("google", "apple", "wechat")) {
            String target = env.getProperty("memora.logto." + provider, "");
            if (!target.isBlank()) targets.put(provider, target);
        }
    }

    List<String> providers() { return List.copyOf(targets.keySet()); }

    void configure(HttpSecurity http) throws Exception {
        if (targets.isEmpty()) return;
        String issuer = env.getRequiredProperty("memora.logto.issuer");
        String callback = env.getRequiredProperty("memora.logto.callback");
        var registration = ClientRegistrations.fromIssuerLocation(issuer)
                .registrationId("logto")
                .clientId(env.getRequiredProperty("memora.logto.client-id"))
                .clientSecret(env.getRequiredProperty("memora.logto.client-secret"))
                .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
                .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
                .redirectUri(callback)
                .scope("openid").build();
        var clients = new InMemoryClientRegistrationRepository(registration);
        var resolver = new DefaultOAuth2AuthorizationRequestResolver(clients, "/oauth2/authorization");
        resolver.setAuthorizationRequestCustomizer(builder -> builder
                .additionalParameters(params -> {
                    var request = org.springframework.web.context.request.RequestContextHolder.currentRequestAttributes();
                    var servlet = (org.springframework.web.context.request.ServletRequestAttributes) request;
                    String target = targets.get(servlet.getRequest().getParameter("provider"));
                    if (target != null) params.put("direct_sign_in", "social:" + target);
                }));
        var users = new OidcUserService();
        http.oauth2Login(login -> login.clientRegistrationRepository(clients)
                .authorizationEndpoint(endpoint -> endpoint.authorizationRequestResolver(resolver))
                .userInfoEndpoint(endpoint -> endpoint.oidcUserService(request -> {
                    var user = users.loadUser(request);
                    String username = accounts.socialAccount(identityKey(issuer, user.getSubject()));
                    return new DefaultOidcUser(user.getAuthorities(), user.getIdToken()) {
                        @Override public String getName() { return username; }
                    };
                }))
                .defaultSuccessUrl("/", true).failureUrl("/?login=failed"));
    }

    static String identityKey(String issuer, String subject) {
        try {
            byte[] value = (issuer + "\n" + subject).getBytes(StandardCharsets.UTF_8);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
