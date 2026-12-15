package com.memora.ops;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Hold traffic until the launcher commits the tested JAR/database pair. */
@Component
@ConditionalOnProperty(name = "memora.delivery.pointer")
@Order(Ordered.HIGHEST_PRECEDENCE + 1)
class DeliveryGate extends OncePerRequestFilter {
    private static final Set<String> PROBES = Set.of("/api/v1/session", "/index.html", "/assets/memora.js");
    private final Path pointer;
    private final String database;
    private final String token;
    private volatile boolean committed;

    DeliveryGate(@Value("${memora.delivery.pointer}") String pointer,
                 @Value("${memora.delivery.database}") String database,
                 @Value("${MEMORA_DELIVERY_TOKEN}") String token, JdbcClient db) {
        this.pointer = Path.of(pointer);
        this.database = database;
        this.token = token;
        if (token.length() < 32 || !database.equals(db.sql("select current_database()").query(String.class).single())) {
            throw new IllegalStateException("Unexpected delivery configuration");
        }
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (!committed) {
            if (Files.isRegularFile(pointer) && Files.readString(pointer).strip().equals(database)) {
                committed = true;
            } else if ("GET".equals(request.getMethod()) && PROBES.contains(request.getRequestURI())
                    && token.equals(request.getHeader("X-Memora-Probe"))) {
                response.setHeader("X-Memora-Candidate", database);
            } else {
                response.setStatus(503);
                response.setHeader("Retry-After", "5");
                return;
            }
        }
        chain.doFilter(request, response);
    }
}
