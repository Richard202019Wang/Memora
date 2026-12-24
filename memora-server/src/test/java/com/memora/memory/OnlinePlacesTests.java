package com.memora.memory;

import java.io.IOException;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class OnlinePlacesTests {
    private final ObjectMapper mapper=new ObjectMapper();
    private final Clock clock=mock(Clock.class);
    private final Instant start=Instant.parse("2026-01-01T00:00:00Z");
    private final ArrayList<URI> calls=new ArrayList<>();
    private static final String SAMPLE="""
            {"features":[
             {"properties":{"name":"Lake Café","street":"Garden Rd","housenumber":"22","city":"Lakeville"},
              "geometry":{"type":"Point","coordinates":[-79.1,45.1]}},
             {"properties":{"name":"Lake Café","street":"Garden Rd","housenumber":"22","city":"Lakeville"},
              "geometry":{"type":"Point","coordinates":[-79.1,45.1]}},
             {"properties":{"name":"Lake Café","city":"Baytown"},"geometry":{"type":"Point","coordinates":[1,2]}},
             {"properties":{"type":"city","name":"例城","country":"Example"},"geometry":{"type":"Point","coordinates":[88,23]}},
             {"properties":{"street":"Maple","housenumber":"10","city":"Lakeville"},"geometry":{"type":"Point","coordinates":[2,5]}},
             {"properties":{"type":"street","name":"Maple"},"geometry":{"type":"Point","coordinates":[2,4]}},
             {"geometry":{"type":"Point","coordinates":[999,2]},"properties":{"name":"Out of bounds"}},
             {"geometry":{"type":"Point","coordinates":["3",2]},"properties":{"name":"Invalid"}},
             {"geometry":{"type":"Polygon","coordinates":[1,2]},"properties":{"name":"Invalid"}}
            ]}
            """;

    private OnlinePlaces mockService() {
        when(clock.instant()).thenReturn(start);
        return new OnlinePlaces(mapper,true,"",uri -> {
            calls.add(uri);
            return SAMPLE.getBytes(StandardCharsets.UTF_8);
        },clock);
    }

    @Test
    void sendsOnlyEscapedSearchToFixedEndpointAndValidatesPoints() {
        var service=mockService();
        String query="湖畔 café & #2?limit=42";
        var items=service.search("private-owner",query);
        URI uri=calls.getFirst();
        assertEquals("https",uri.getScheme());
        assertEquals("photon.komoot.io",uri.getHost());
        assertEquals("/api/",uri.getPath());
        assertNull(uri.getFragment());
        assertEquals(2,uri.getRawQuery().split("&").length);
        assertEquals("limit=6&q="+query, URLDecoder.decode(uri.getRawQuery(),StandardCharsets.UTF_8));
        assertEquals(5,items.size());
        assertEquals("22 Garden Rd, Lakeville",items.getFirst().area());
        assertEquals(45.1,items.getFirst().latitude());
        assertEquals(-79.1,items.getFirst().longitude());
        assertEquals("Baytown",items.get(1).area());
        assertTrue(items.get(2).city());
        assertEquals("10 Maple",items.get(3).label());
        assertTrue(items.get(4).approximate());
    }

    @Test
    void cacheIsOwnerScopedAndExpiresWhileThrottleIsShared() {
        var service=mockService();
        service.search("a","Cafe");
        service.search("a","  Cafe  ");
        assertEquals(HttpStatus.TOO_MANY_REQUESTS,
                assertThrows(ResponseStatusException.class,()->service.search("b","Cafe")).getStatusCode());
        when(clock.instant()).thenReturn(start.plusSeconds(6));
        service.search("b","Cafe");
        assertEquals(2,calls.size());
        when(clock.instant()).thenReturn(start.plusSeconds(1801));
        service.search("a","Cafe");
        assertEquals(3,calls.size());
    }

    @Test
    void guardLimitsExternalTrafficAndRejectsInvalidQueriesBeforeSending() {
        var service=mockService();
        for (String query:new String[]{" ",null,"bad\ntext","x".repeat(241)})
            assertThrows(ResponseStatusException.class,()->service.search("a",query));
        for (int i=0;i<12;i++) {
            when(clock.instant()).thenReturn(start.plusSeconds(10L*i));
            service.search("a","shop "+i);
        }
        when(clock.instant()).thenReturn(start.plusSeconds(200));
        var limited=assertThrows(ResponseStatusException.class,()->service.search("a","shop 13"));
        assertTrue(Long.parseLong(limited.getHeaders().getFirst("Retry-After"))>86000);
        assertEquals(12,calls.size());
        when(clock.instant()).thenReturn(start.plusSeconds(86401));
        service.search("a","shop 13");
        assertEquals(13,calls.size());
    }

    @Test
    void optionalProviderIsExplicitAndKeepsTheKeyOnTheServer() {
        when(clock.instant()).thenReturn(start);
        var service=new OnlinePlaces(mapper,true,"fixture-token",uri -> {
            calls.add(uri);
            return """
                {"features":[
                 {"properties":{"name":"Lake Café","result_type":"amenity","address_line2":"22 Garden Rd, Lakeville"},
                  "geometry":{"type":"Point","coordinates":[1,2]}},
                 {"properties":{"address_line1":"10 Oak Rd","formatted":"10 Oak Rd, Baytown","result_type":"building"},
                  "geometry":{"type":"Point","coordinates":[3,4]}}]}
                """.getBytes(StandardCharsets.UTF_8);
        },clock);
        assertEquals("Geoapify",service.provider());
        var results=service.search("test","Lake & Café");
        assertEquals("api.geoapify.com",calls.getFirst().getHost());
        assertEquals("22 Garden Rd, Lakeville",results.getFirst().area());
        assertEquals("10 Oak Rd, Baytown",results.getLast().area());
        assertFalse(mapper.writeValueAsString(results).contains("fixture-token"));
        assertEquals(1,calls.size());
    }

    @Test
    void failureAndOfflineModeDoNotLeakOrRetry() {
        when(clock.instant()).thenReturn(start);
        for (var sample:new byte[][]{null,"malformed".getBytes(),"{}".getBytes(),new byte[140000]}) {
            var service=new OnlinePlaces(mapper,true,"",uri -> {
                calls.add(uri);
                if (sample==null) throw new IOException(uri.toString());
                return sample;
            },clock);
            var error=assertThrows(ResponseStatusException.class,()->service.search("a","secret"));
            assertEquals(HttpStatus.BAD_GATEWAY,error.getStatusCode());
            assertFalse(error.getMessage().contains("secret"));
        }
        var disabled=new OnlinePlaces(mapper,false,"",uri -> {throw new AssertionError();},clock);
        assertThrows(ResponseStatusException.class,()->disabled.search("a","secret"));
        assertEquals(4,calls.size());
    }
}
