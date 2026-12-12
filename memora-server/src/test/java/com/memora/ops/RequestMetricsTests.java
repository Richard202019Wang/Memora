package com.memora.ops;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class RequestMetricsTests {
    private static final String TOKEN = "a".repeat(48);

    @Test void hidesMetricsWithoutExplicitSecret() throws Exception {
        for (String token : new String[]{"",TOKEN}) {
            var filter = new RequestMetrics(token, new LocalTracing(false, ""));
            var r = new MockHttpServletRequest("GET","/internal/metrics");
            r.addHeader("Authorization","Bearer " + "z".repeat(48));
            var out = new MockHttpServletResponse();
            filter.doFilter(r, out, (req,res) -> fail());
            assertEquals(404,out.getStatus());
            assertTrue(out.getContentAsString().isEmpty());
        }
    }

    @Test void recordsFixedStagesWithoutLoggingRequestPathsOrContent() throws Exception {
        var filter = new RequestMetrics(TOKEN, new LocalTracing(false, ""));
        var query = new MockHttpServletRequest("POST","/api/v1/memories/private-path");
        query.setQueryString("q=private-question");
        var result = new MockHttpServletResponse();
        filter.doFilter(query, result, (req,res) -> RequestMetrics.stage(RequestMetrics.Stage.READING, () -> 0));
        assertNotNull(result.getHeader("X-Memora-Trace"));
        assertNull(result.getHeader("X-Memora-Tracing"));
        RequestMetrics.stage(RequestMetrics.Stage.READING, () -> 0);
        var get = new MockHttpServletRequest("GET","/internal/metrics");
        get.addHeader("Authorization","Bearer " + TOKEN);
        var out = new MockHttpServletResponse();
        filter.doFilter(get,out,(req,res) -> fail());
        String body = out.getContentAsString();
        assertTrue(body.contains("memora_stage_seconds_count{stage=\"READING\"} 1"));
        assertTrue(body.contains("route=\"notes\",status=\"2xx\""));
        assertTrue(body.contains("memora_in_flight 0"));
        assertFalse(body.contains("private"));
        assertFalse(body.contains(TOKEN));
    }
}
