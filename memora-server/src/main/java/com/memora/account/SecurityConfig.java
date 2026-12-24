package com.memora.account;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.core.session.SessionRegistry;
import org.springframework.security.core.session.SessionRegistryImpl;
import org.springframework.security.web.session.HttpSessionEventPublisher;

@Configuration
class SecurityConfig {
    @Bean
    SessionRegistry sessionRegistry() { return new SessionRegistryImpl(); }

    @Bean
    HttpSessionEventPublisher sessionEvents() { return new HttpSessionEventPublisher(); }

    @Bean
    PasswordEncoder passwords() {
        return Pbkdf2PasswordEncoder.defaultsForSpringSecurity_v5_8();
    }

    @Bean
    UserDetailsService users(JdbcClient db) {
        return name -> db.sql("SELECT username, password_hash FROM accounts WHERE "
                        + (name.contains("@") ? "email_key" : "username") + " = ? AND password_hash IS NOT NULL")
                .param(name.contains("@") ? Mailbox.key(name) : name)
                .query((row, index) -> User.withUsername(row.getString("username"))
                        .password(row.getString("password_hash")).roles("USER").build())
                .optional().orElseThrow(() -> new UsernameNotFoundException("Unknown account"));
    }

    @Bean
    SecurityFilterChain security(HttpSecurity http, SocialLogin social, VerificationCodes codes, SessionRegistry sessions) throws Exception {
        social.configure(http);
        http.addFilterBefore(new LoginThrottle(codes),
                org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter.class);
        return http
                .sessionManagement(session -> session.maximumSessions(-1).sessionRegistry(sessions)
                        .expiredSessionStrategy(event -> {
                            if ("/".equals(event.getRequest().getRequestURI())) event.getResponse().sendRedirect("/");
                            else event.getResponse().setStatus(401);
                        }))
                // The local agent authenticates each POST with its own capability, never the browser session.
                .csrf(csrf -> csrf.ignoringRequestMatchers("/api/v1/connector-agent/*"))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(org.springframework.http.HttpMethod.POST, "/api/v1/connector-agent/*").permitAll()
                        .requestMatchers("/", "/index.html", "/styles.css", "/assets/**", "/notes.js", "/assistant.js", "/sw.js", "/error",
                                "/api/v1/session", "/api/v1/accounts", "/api/v1/reset-codes", "/api/v1/password-reset", "/api/v1/registration-codes").permitAll()
                        .anyRequest().authenticated())
                .requestCache(cache -> cache.disable())
                .exceptionHandling(errors -> errors.authenticationEntryPoint(
                        (request, response, failure) -> response.setStatus(401)))
                .formLogin(login -> login.loginProcessingUrl("/api/v1/login")
                        .successHandler((request, response, auth) -> response.setStatus(204))
                        .failureHandler((request, response, failure) -> response.setStatus(401))
                        .permitAll())
                .logout(logout -> logout.logoutUrl("/api/v1/logout")
                        .logoutSuccessHandler((request, response, auth) -> response.setStatus(204)))
                .build();
    }
}
