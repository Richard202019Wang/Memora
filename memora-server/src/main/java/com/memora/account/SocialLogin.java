package com.memora.account;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.core.env.Environment;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.oauth2.client.CommonOAuth2Provider;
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
    private final Map<String, String> links = new LinkedHashMap<>();
    private final Accounts accounts;
    private final Environment env;

    SocialLogin(Accounts accounts, Environment env) {
        this.accounts = accounts;
        this.env = env;
        for (String provider : List.of("google", "apple", "wechat")) {
            String target = env.getProperty("memora.logto." + provider, "");
            if (!target.isBlank()) {
                targets.put(provider, target);
                links.put(provider, "/oauth2/authorization/logto?provider=" + provider);
            }
        }
        if (!env.getProperty("memora.google.client-id", "").isBlank()
                && !env.getProperty("memora.google.client-secret", "").isBlank()) {
            if (targets.containsKey("google")) throw new IllegalStateException("Choose one Google sign-in provider");
            links.put("google", "/oauth2/authorization/google");
        }
    }

    Map<String, String> providers() { return Map.copyOf(links); }

    private ClientRegistration logto() {
        String issuer = env.getRequiredProperty("memora.logto.issuer");
        String callback = env.getRequiredProperty("memora.logto.callback");
        return ClientRegistrations.fromIssuerLocation(issuer)
                .registrationId("logto")
                .clientId(env.getRequiredProperty("memora.logto.client-id"))
                .clientSecret(env.getRequiredProperty("memora.logto.client-secret"))
                .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
                .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
                .redirectUri(callback)
                .scope("openid").build();
    }

    void configure(HttpSecurity http) throws Exception {
        if (links.isEmpty()) return;
        var registrations = new ArrayList<ClientRegistration>();
        if (!targets.isEmpty()) registrations.add(logto());
        if (links.containsKey("google") && !targets.containsKey("google")) {
            registrations.add(CommonOAuth2Provider.GOOGLE.getBuilder("google")
                    .clientId(env.getRequiredProperty("memora.google.client-id"))
                    .clientSecret(env.getRequiredProperty("memora.google.client-secret"))
                    .redirectUri("http://127.0.0.1:8080/login/oauth2/code/google")
                    .scope("openid").build());
        }
        var clients = new InMemoryClientRegistrationRepository(registrations);
        var resolver = new DefaultOAuth2AuthorizationRequestResolver(clients, "/oauth2/authorization");
        resolver.setAuthorizationRequestCustomizer(builder -> builder
                .additionalParameters(params -> {
                    var request = org.springframework.web.context.request.RequestContextHolder.currentRequestAttributes();
                    var servlet = (org.springframework.web.context.request.ServletRequestAttributes) request;
                    if (!servlet.getRequest().getServletPath().equals("/oauth2/authorization/logto")) return;
                    String target = targets.get(servlet.getRequest().getParameter("provider"));
                    if (target != null) params.put("direct_sign_in", "social:" + target);
                }));
        var users = new OidcUserService();
        http.oauth2Login(login -> login.clientRegistrationRepository(clients)
                .authorizationEndpoint(endpoint -> endpoint.authorizationRequestResolver(resolver))
                .userInfoEndpoint(endpoint -> endpoint.oidcUserService(request -> {
                    var user = users.loadUser(request);
                    String issuer = request.getClientRegistration().getProviderDetails().getIssuerUri();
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
