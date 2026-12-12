package com.memora.ops;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.LongAdder;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Fixed labels only. Neither user identifiers nor arbitrary paths enter the registry. */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 5)
public class RequestMetrics extends OncePerRequestFilter {
    private static final Logger log = LoggerFactory.getLogger(RequestMetrics.class);
    public enum Stage { FEEDBACK, RETRIEVAL, RANKING, READING, FULL_SCAN, VERIFY }
    private static final ThreadLocal<RequestMetrics> CURRENT = new ThreadLocal<>();
    private final byte[] bearer;
    private final LocalTracing tracing;
    private final Map<String, Timer> timers = new ConcurrentHashMap<>();
    private final LongAdder active = new LongAdder();

    RequestMetrics(@Value("${MEMORA_METRICS_TOKEN:}") String token, LocalTracing tracing) {
        this.tracing = tracing;
        bearer = token.length() >= 32 ? ("Bearer " + token).getBytes(StandardCharsets.UTF_8) : null;
    }

    private static final class Timer {
        final LongAdder calls = new LongAdder();
        final LongAdder nanos = new LongAdder();

        void record(long duration) {
            calls.increment();
            nanos.add(duration);
        }
    }

    private static String group(String path) {
        if (path.equals("/api/v1/assistant") || path.equals("/api/v1/assistant/stream")) return "ask";
        if (path.startsWith("/api/v1/assistant/feedback")) return "feedback";
        if (path.startsWith("/api/v1/memories")) return "notes";
        if (path.startsWith("/api/v1/imports")) return "imports";
        if (path.startsWith("/api/v1/media")) return "media";
        return "other";
    }

    public static <T> T stage(Stage stage, Supplier<T> work) {
        long start = System.nanoTime();
        try {
            return LocalTracing.stage(stage, work);
        } finally {
            finish(stage, start);
        }
    }

    private static void finish(Stage stage, long start) {
        var instance = CURRENT.get();
        if (instance == null) return;
        long duration = System.nanoTime() - start;
        instance.timers.computeIfAbsent("stage=\"" + stage + "\"", key -> new Timer()).record(duration);
        log.info("trace={} stage={} durationMs={}", MDC.get("request"), stage, duration / 1_000_000);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse resp, FilterChain chain)
            throws IOException, ServletException {
        String path = req.getRequestURI();
        if (path.equals("/internal/metrics")) {
            String value = req.getHeader("Authorization");
            if (bearer == null || !"GET".equals(req.getMethod()) || value == null ||
                    !MessageDigest.isEqual(bearer, value.getBytes(StandardCharsets.UTF_8))) {
                resp.setStatus(404);
                return;
            }
            resp.setHeader("Cache-Control", "no-store");
            resp.setContentType("text/plain; version=0.0.4; charset=utf-8");
            resp.getWriter().print(snapshot());
            return;
        }
        if (!path.startsWith("/api/v1/")) {
            chain.doFilter(req, resp);
            return;
        }
        String route = group(path);
        var request = tracing.begin(route);
        var context = request.root().getSpanContext();
        String id = context.isValid() ? context.getTraceId() : UUID.randomUUID().toString();
        if (context.isSampled()) resp.setHeader("X-Memora-Tracing", "enabled");
        resp.setHeader("X-Memora-Trace", id);
        long start = System.nanoTime();
        active.increment();
        boolean completed = false;
        try (var scope = request.activate(); var ignored = MDC.putCloseable("request", id)) {
            CURRENT.set(this);
            chain.doFilter(req, resp);
            completed = true;
        } finally {
            CURRENT.remove();
            active.decrement();
            int code = completed ? resp.getStatus() : 500;
            request.end(code);
            int status = code / 100;
            long elapsed = System.nanoTime() - start;
            timers.computeIfAbsent("route=\"" + route + "\",status=\"" + status + "xx\"", k -> new Timer()).record(elapsed);
            if ("ask".equals(route) || status >= 5) {
                log.info("trace={} route={} http={}xx durationMs={}", id, route, status, elapsed / 1_000_000);
            }
        }
    }

    String snapshot() {
        var out = new StringBuilder("# TYPE memora_in_flight gauge\nmemora_in_flight ").append(active.sum()).append('\n');
        out.append("# TYPE memora_heap_bytes gauge\nmemora_heap_bytes ")
                .append(Runtime.getRuntime().totalMemory() - Runtime.getRuntime().freeMemory()).append('\n');
        for (String key : new String[]{"route","stage"}) {
            String name = "memora_" + key + "_seconds";
            out.append("# TYPE ").append(name).append(" summary\n");
            timers.forEach((labels, timer) -> {
                if (!labels.startsWith(key + "=")) return;
                out.append(name).append("_count{").append(labels).append("} ").append(timer.calls.sum()).append('\n');
                out.append(name).append("_sum{").append(labels).append("} ").append(timer.nanos.sum() / 1e9).append('\n');
            });
        }
        return out.toString();
    }
}
