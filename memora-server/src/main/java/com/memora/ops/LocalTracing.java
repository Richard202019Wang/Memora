package com.memora.ops;

import io.opentelemetry.api.common.Attributes;
import io.opentelemetry.api.trace.Span;
import io.opentelemetry.api.trace.SpanKind;
import io.opentelemetry.api.trace.StatusCode;
import io.opentelemetry.api.trace.Tracer;
import io.opentelemetry.context.Context;
import io.opentelemetry.context.ContextKey;
import io.opentelemetry.context.Scope;
import io.opentelemetry.exporter.otlp.http.trace.OtlpHttpSpanExporter;
import io.opentelemetry.sdk.resources.Resource;
import io.opentelemetry.sdk.trace.SdkTracerProvider;
import io.opentelemetry.sdk.trace.export.BatchSpanProcessor;
import jakarta.annotation.PreDestroy;
import java.net.URI;
import java.time.Duration;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Private SDK instance. Never import remote trace headers, baggage or machine metadata. */
@Component
public final class LocalTracing {
    private static final org.slf4j.Logger log = LoggerFactory.getLogger(LocalTracing.class);
    private static final ContextKey<Request> CURRENT = ContextKey.named("memora.request");
    private final SdkTracerProvider provider;
    private final Tracer tracer;

    @Autowired
    LocalTracing(@Value("${MEMORA_TRACING_ENABLED:false}") boolean enabled,
                 @Value("${MEMORA_OTLP_ENDPOINT:http://127.0.0.1:14318/v1/traces}") String endpoint) {
        this(enabled ? connect(endpoint) : null);
    }

    LocalTracing(SdkTracerProvider provider) {
        this.provider = provider;
        tracer = provider == null ? null : provider.get("com.memora");
    }

    private static SdkTracerProvider connect(String endpoint) {
        try {
            if (!endpoint.matches("http://127[.]0[.]0[.]1:[1-9][0-9]{0,4}/v1/traces")
                    || URI.create(endpoint).getPort() > 65535) {
                log.warn("Local tracing disabled. Use http://127.0.0.1:<port>/v1/traces.");
                return null;
            }
            var exporter = OtlpHttpSpanExporter.builder().setEndpoint(endpoint)
                    .setTimeout(Duration.ofSeconds(2)).setConnectTimeout(Duration.ofMillis(500))
                    .setRetryPolicy(null).build(); // Discard failed batches when the local collector is offline.
            var processor = BatchSpanProcessor.builder(exporter)
                    .setMaxQueueSize(512).setMaxExportBatchSize(64)
                    .setScheduleDelay(Duration.ofSeconds(1)).setExporterTimeout(Duration.ofSeconds(3)).build();
            var sdk = SdkTracerProvider.builder()
                    .setResource(Resource.create(Attributes.builder().put("service.name", "memora").build()))
                    .addSpanProcessor(processor).build();
            log.info("Local OpenTelemetry tracing enabled.");
            return sdk;
        } catch (RuntimeException unavailable) {
            log.warn("Local tracing unavailable. Continuing without trace export.");
            return null;
        }
    }

    @PreDestroy
    void close() {
        if (provider != null) provider.close();
    }

    record Request(Tracer tracer, Span root, AtomicInteger calls) {
        Scope activate() {
            return Context.root().with(CURRENT, this).with(root).makeCurrent();
        }

        void end(int status) {
            root.setAttribute("http.response.status_code", status);
            if (status >= 500) root.setStatus(StatusCode.ERROR);
            root.end();
        }
    }

    Request begin(String route) {
        Span server = tracer == null ? Span.getInvalid()
                : tracer.spanBuilder("memora.api." + route).setSpanKind(SpanKind.SERVER).setNoParent().startSpan();
        return new Request(tracer, server, new AtomicInteger());
    }

    /** A failure after the first NDJSON chunk still has a successful HTTP status. */
    public static void streamError(int code) {
        var request = Context.current().get(CURRENT);
        if (request != null) request.root.setStatus(StatusCode.ERROR).setAttribute("memora.stream.error_code", code);
    }

    static <T> T stage(RequestMetrics.Stage stage, Supplier<T> work) {
        var request = Context.current().get(CURRENT);
        if (request == null || request.tracer == null) return work.get();
        String name = "memora.assistant." + stage.name().toLowerCase(Locale.ROOT);
        return child(request.tracer.spanBuilder(name).startSpan(), work::get);
    }

    /** Only a fixed vocabulary is allowed. Never attach prompts, SQL, keys, paths or exceptions. */
    public enum Call {
        CHAT("ollama.chat"), EMBEDDING("ollama.embedding"), SEARCH("postgres.search"),
        CACHE_GET("redis.get"), CACHE_SET("redis.set"), RERANK("reranker.score");

        private final String name;

        Call(String name) {
            this.name = "memora." + name;
        }

        public <T, E extends Exception> T trace(Work<T, E> work) throws E {
            var request = Context.current().get(CURRENT);
            if (request == null || request.tracer == null) return work.run();
            // Large whole-notebook scans retain the parent stage and continue all model calls.
            if (request.calls.incrementAndGet() > 128) {
                request.root.setAttribute("memora.calls.truncated", true);
                return work.run();
            }
            return child(request.tracer.spanBuilder(name).setSpanKind(SpanKind.CLIENT).startSpan(), work);
        }
    }

    @FunctionalInterface
    public interface Work<T, E extends Exception> {
        T run() throws E;
    }

    private static <T, E extends Exception> T child(Span span, Work<T, E> work) throws E {
        try (var scope = span.makeCurrent()) {
            return work.run();
        } catch (Exception | Error failure) {
            span.setStatus(StatusCode.ERROR);
            throw failure;
        } finally {
            span.end();
        }
    }
}
