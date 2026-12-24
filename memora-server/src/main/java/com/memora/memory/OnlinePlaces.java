package com.memora.memory;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import javax.net.ssl.HttpsURLConnection;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** Explicit, occasional searches only. Never invoked by imports or the note organizer. */
@Service
class OnlinePlaces {
    record Result(String label, String area, double latitude, double longitude, boolean city, boolean approximate) {}
    private record Key(String owner, String query) {}
    private record Entry(Instant expires, List<Result> matches) {}
    interface Fetch { byte[] get(URI uri) throws IOException; }

    private static final String GEOAPIFY = "https://api.geoapify.com/v1/geocode/search?format=geojson&limit=6&text=";
    private static final String ENDPOINT = "https://photon.komoot.io/api/?limit=6&q=";
    private static final int MAX_BYTES = 128 * 1024;
    private static final Set<String> REGIONS = Set.of("city", "town", "village", "locality", "district",
            "county", "state", "country", "postcode", "suburb", "neighbourhood");
    private final ObjectMapper json;
    private final Fetch fetch;
    private final Clock clock;
    private final boolean enabled;
    private final String apiKey;
    private final Map<Key,Entry> cache = new HashMap<>();
    private final ArrayDeque<Instant> attempts = new ArrayDeque<>();
    private Instant next = Instant.MIN;

    @Autowired
    OnlinePlaces(ObjectMapper json, @Value("${MEMORA_ONLINE_PLACES:true}") boolean enabled,
                 @Value("${MEMORA_GEOAPIFY_KEY:}") String apiKey) {
        this(json, enabled, apiKey, OnlinePlaces::download, Clock.systemUTC());
    }

    OnlinePlaces(ObjectMapper json, boolean enabled, String apiKey, Fetch fetch, Clock clock) {
        this.apiKey=apiKey.strip();
        this.json=json;
        this.fetch=fetch;
        this.enabled=enabled;
        this.clock=clock;
    }

    String provider() {
        if (!enabled) return "off";
        return apiKey.isEmpty() ? "Photon" : "Geoapify";
    }

    List<Result> search(String owner,String input) {
        if (!enabled) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        if (input==null || input.length()>240 || input.isBlank() || input.codePoints().anyMatch(Character::isISOControl))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        var key = new Key(owner,input.strip());
        var cached = reserve(key);
        if (cached!=null) return cached.matches();
        try {
            String text=URLEncoder.encode(key.query(),StandardCharsets.UTF_8);
            var uri = URI.create(apiKey.isEmpty() ? ENDPOINT+text
                    : GEOAPIFY+text+"&apiKey="+URLEncoder.encode(apiKey,StandardCharsets.UTF_8));
            var matches = parse(fetch.get(uri));
            synchronized (this) {
                cache.put(key,new Entry(clock.instant().plus(Duration.ofMinutes(30)),matches));
            }
            return matches;
        } catch (ResponseStatusException limited) {
            synchronized (this) {
                next=clock.instant().plus(Duration.ofMinutes(5));
            }
            throw throttled(300);
        } catch (IOException | tools.jackson.core.JacksonException failure) {
            // Never include provider URLs, search terms or response bodies in logs or error messages.
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY);
        }
    }

    private synchronized Entry reserve(Key key) {
        var now = clock.instant();
        cache.values().removeIf(entry -> !entry.expires().isAfter(now));
        var hit = cache.get(key);
        if (hit!=null) return hit;
        // Conservative per-process budgets, shared across accounts. Never fail over to a second service.
        int budget = apiKey.isEmpty() ? 12 : 3000;
        var cutoff = now.minus(Duration.ofDays(1));
        while (!attempts.isEmpty() && !attempts.peek().isAfter(cutoff)) attempts.remove();
        if (attempts.size()>=budget)
            throw throttled(1+Duration.between(now,attempts.getFirst().plus(Duration.ofDays(1))).toSeconds());
        if (now.isBefore(next)) throw throttled(1+Duration.between(now,next).toSeconds());
        attempts.add(now);
        next=now.plusSeconds(apiKey.isEmpty() ? 5 : 1);
        return null;
    }

    private static ResponseStatusException throttled(long seconds) {
        return new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS) {
            @Override public HttpHeaders getHeaders() {
                var headers=new HttpHeaders();
                headers.set(HttpHeaders.RETRY_AFTER,Long.toString(seconds));
                return headers;
            }
        };
    }

    private static byte[] download(URI uri) throws IOException {
        var connection = (HttpsURLConnection) uri.toURL().openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setUseCaches(false);
        connection.setConnectTimeout(3000);
        connection.setReadTimeout(4500);
        connection.setRequestProperty("User-Agent","Memora/1.0 (https://github.com/Richard202019Wang/Memora)");
        connection.setRequestProperty("Accept","application/json");
        try {
            int status=connection.getResponseCode();
            if (status==429) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
            if (status!=200 || connection.getContentLengthLong()>MAX_BYTES) throw new IOException();
            try (var body=connection.getInputStream()) {
                return body.readNBytes(MAX_BYTES+1);
            }
        } finally {
            connection.disconnect();
        }
    }

    private List<Result> parse(byte[] bytes) throws IOException {
        if (bytes.length>MAX_BYTES) throw new IOException();
        var features=json.readTree(bytes).path("features");
        if (!features.isArray()) throw new IOException();
        var matches = new LinkedHashSet<Result>();
        for (var item:features) {
            var geometry=item.path("geometry");
            var point=geometry.path("coordinates");
            if (!"Point".equals(field(geometry,"type")) || !point.isArray()
                    || !point.path(0).isNumber() || !point.path(1).isNumber()) continue;
            double lon=point.path(0).asDouble(),lat=point.path(1).asDouble();
            if (!NearbyPlaces.valid(lat,lon)) continue;
            var props=item.path("properties");
            var type=field(props,apiKey.isEmpty() ? "type" : "result_type");
            var city=REGIONS.contains(type);
            var name=field(props,"name");
            var street=(field(props,"housenumber")+" "+field(props,"street")).strip();
            if (name.isBlank()) name=field(props,"address_line1");
            if (name.isBlank()) name=street;
            if (name.isBlank()) continue;
            if (!apiKey.isEmpty()) {
                String address=field(props,"address_line2");
                if (field(props,"name").isBlank() && !city) address=field(props,"formatted");
                matches.add(new Result(shorten(name,120),shorten(address,240),lat,lon,city,
                        !type.equals("amenity") && !type.equals("building")));
                if (matches.size()==6) break;
                continue;
            }
            var parts=new LinkedHashSet<String>();
            if (!street.isBlank() && !city) parts.add(street);
            for (String part: List.of("district","city","state","postcode","country")) {
                var value=field(props,part);
                if (!value.isBlank() && !value.equals(name)) parts.add(value);
            }
            matches.add(new Result(shorten(name,120),shorten(String.join(", ",parts),240),lat,lon,city,
                    city || "street".equals(type) || "highway".equals(field(props,"osm_key"))));
            if (matches.size()==6) break;
        }
        return List.copyOf(matches);
    }

    private static String field(JsonNode obj,String key) {
        var value=obj.path(key);
        return value.isString() ? value.asString().replaceAll("[\\p{Cc}\\p{Cf}]+"," ").strip() : "";
    }

    private static String shorten(String value,int length) {
        if (value.length()<=length) return value;
        return value.substring(0, Character.isHighSurrogate(value.charAt(length-1)) ? length-1 : length);
    }
}
