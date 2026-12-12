package com.memora.ops;

import static com.memora.ops.LocalTracing.Call;
import static com.memora.ops.RequestMetrics.Stage;
import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import io.opentelemetry.api.common.AttributeKey;
import io.opentelemetry.api.trace.Span;
import io.opentelemetry.api.trace.SpanKind;
import io.opentelemetry.api.trace.StatusCode;
import io.opentelemetry.context.Context;
import io.opentelemetry.sdk.testing.exporter.InMemorySpanExporter;
import io.opentelemetry.sdk.trace.SdkTracerProvider;
import io.opentelemetry.sdk.trace.export.SimpleSpanProcessor;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class LocalTracingTests {
    private final InMemorySpanExporter sink = InMemorySpanExporter.create();
    private final LocalTracing sdk = new LocalTracing(SdkTracerProvider.builder()
            .addSpanProcessor(SimpleSpanProcessor.create(sink)).build());
    private final RequestMetrics filter = new RequestMetrics("", sdk);

    @AfterEach void close() {
        sdk.close();
    }

    @Test void correlatesRequestStagesAndCallsIncludingVirtualThreads() throws Exception {
        var query = new MockHttpServletRequest("POST", "/api/v1/assistant/stream");
        String external = "a".repeat(32);
        query.addHeader("traceparent", "00-" + external + "-1111111111111111-01");
        var response = new MockHttpServletResponse();
        filter.doFilter(query, response, (req, res) -> {
            assertEquals(response.getHeader("X-Memora-Trace"), MDC.get("request"));
            int answer = RequestMetrics.stage(Stage.RANKING, () -> {
                var result = new CompletableFuture<Integer>();
                Thread.startVirtualThread(Context.current().wrap(() -> {
                    result.complete(Call.RERANK.trace(() -> 8));
                }));
                return result.orTimeout(3, TimeUnit.SECONDS).join();
            });
            assertEquals(8, answer);
        });
        String trace = response.getHeader("X-Memora-Trace");
        assertEquals("enabled", response.getHeader("X-Memora-Tracing"));
        assertTrue(trace.matches("[0-9a-f]{32}"));
        assertNotEquals(external, trace);
        assertNull(MDC.get("request"));
        assertFalse(Span.current().getSpanContext().isValid());
        RequestMetrics.stage(Stage.READING, () -> Call.CHAT.trace(() -> "idle warmup"));
        var spans = sink.getFinishedSpanItems();
        assertEquals(3, spans.size());
        assertTrue(spans.stream().allMatch(s -> s.getTraceId().equals(trace)));
        var call = spans.get(0);
        var stage = spans.get(1);
        var root = spans.get(2);
        assertEquals("memora.api.ask", root.getName());
        assertEquals(SpanKind.SERVER, root.getKind());
        assertFalse(root.getParentSpanContext().isValid());
        assertEquals("memora.assistant.ranking", stage.getName());
        assertEquals(root.getSpanId(), stage.getParentSpanId());
        assertEquals("memora.reranker.score", call.getName());
        assertEquals(stage.getSpanId(), call.getParentSpanId());
    }

    @Test void errorsDoNotExposeContentAndFailedStagesStillFinish() {
        var query = new MockHttpServletRequest("POST", "/api/v1/memories/private-note");
        query.addHeader("Authorization", "private-secret");
        query.setContent("private-question".getBytes(StandardCharsets.UTF_8));
        var response = new MockHttpServletResponse();
        assertThrows(IllegalStateException.class, () -> filter.doFilter(query, response, (r, s) ->
                RequestMetrics.stage(Stage.RETRIEVAL, () -> Call.EMBEDDING.trace(() -> {
                    throw new IllegalStateException("private-answer");
                }))));
        var spans = sink.getFinishedSpanItems();
        assertEquals(3, spans.size());
        for (var span : spans) {
            assertEquals(StatusCode.ERROR, span.getStatus().getStatusCode());
            assertTrue(span.getStatus().getDescription().isEmpty());
            assertTrue(span.getEvents().isEmpty());
            assertFalse(span.toString().contains("private-"));
        }
        assertEquals("memora.api.notes", spans.getLast().getName());
        assertTrue(filter.snapshot().contains("memora_in_flight 0"));
        assertTrue(filter.snapshot().contains("stage=\"RETRIEVAL\"} 1"));
    }

    @Test void marksApplicationErrorsOnSuccessfulHttpStreams() throws Exception {
        var query = new MockHttpServletRequest("POST", "/api/v1/assistant/stream");
        var response = new MockHttpServletResponse();
        filter.doFilter(query, response, (req, res) -> LocalTracing.streamError(503));
        var span = sink.getFinishedSpanItems().getFirst();
        assertEquals(StatusCode.ERROR, span.getStatus().getStatusCode());
        assertEquals(200L, span.getAttributes().get(AttributeKey.longKey("http.response.status_code")));
        assertEquals(503L, span.getAttributes().get(AttributeKey.longKey("memora.stream.error_code")));
    }

    @Test void capsDiagnosticSpansWithoutTruncatingScanWork() throws Exception {
        var query = new MockHttpServletRequest("POST", "/api/v1/assistant");
        var count = new AtomicInteger();
        filter.doFilter(query, new MockHttpServletResponse(), (req, res) -> RequestMetrics.stage(Stage.FULL_SCAN, () -> {
            for (int i = 0; i < 200; i++) Call.CHAT.trace(count::incrementAndGet);
            return null;
        }));
        var spans = sink.getFinishedSpanItems();
        assertEquals(200, count.get());
        assertEquals(130, spans.size());
        assertEquals(true, spans.getLast().getAttributes().get(AttributeKey.booleanKey("memora.calls.truncated")));
    }

    @Test void rejectsRemoteOrAmbiguousEndpoint() throws Exception {
        for (String url : List.of("https://example.test/v1/traces", "http://127.0.0.1:14318@example.test/v1/traces",
                "http://127.0.0.1:14318/v1/traces?t=secret", "http://127.0.0.1:99999/v1/traces")) {
            var local = new LocalTracing(true, url);
            try {
                var response = new MockHttpServletResponse();
                new RequestMetrics("", local).doFilter(new MockHttpServletRequest("GET", "/api/v1/session"),
                        response, (r, s) -> {});
                assertNull(response.getHeader("X-Memora-Tracing"));
                assertNotNull(response.getHeader("X-Memora-Trace"));
            } finally {
                local.close();
            }
        }
    }

    @Test void exportsOnlyFixedNamesToLoopbackOtlpAndToleratesCollectorFailure() throws Exception {
        var received = new CompletableFuture<String>();
        HttpServer collector = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        collector.createContext("/v1/traces", exchange -> {
            try (exchange) {
                String protobuf = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.ISO_8859_1);
                received.complete(exchange.getRequestHeaders().getFirst("Content-Type") + " " + protobuf);
                exchange.sendResponseHeaders(503, -1);
            }
        });
        collector.start();
        var local = new LocalTracing(true, "http://127.0.0.1:" + collector.getAddress().getPort() + "/v1/traces");
        try {
            var query = new MockHttpServletRequest("GET", "/api/v1/memories/private-path");
            query.setQueryString("q=private-query");
            query.addHeader("Cookie", "JSESSIONID=private-session");
            var response = new MockHttpServletResponse();
            new RequestMetrics("", local).doFilter(query, response, (r, s) -> response.setStatus(200));
            assertEquals("enabled", response.getHeader("X-Memora-Tracing"));
            String data = received.get(6, TimeUnit.SECONDS);
            assertTrue(data.contains("application/x-protobuf"));
            assertTrue(data.contains("service.name"));
            assertTrue(data.contains("memora.api.notes"));
            assertFalse(data.contains("private-"));
            assertEquals(200, response.getStatus());
        } finally {
            local.close();
            collector.stop(0);
        }
    }
}
