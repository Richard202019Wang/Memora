package com.memora.connector;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** Requests go only to Google's fixed endpoints. Never expose provider errors or tokens in logs. */
@Component
class YouTubeApi {
    static final String SCOPE = "https://www.googleapis.com/auth/youtube.readonly";
    static final String CALLBACK = "http://127.0.0.1:8080/api/v1/youtube/callback";
    private static final String TOKEN = "https://oauth2.googleapis.com/token";
    private static final String API = "https://www.googleapis.com/youtube/v3/";
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();
    private final ObjectMapper json;
    private final String id, secret;

    YouTubeApi(Environment env, ObjectMapper json) {
        this.json = json;
        id = env.getProperty("memora.youtube.client-id", env.getProperty("memora.google.client-id", ""));
        secret = env.getProperty("memora.youtube.client-secret", env.getProperty("memora.google.client-secret", ""));
    }

    boolean configured() { return !id.isBlank() && !secret.isBlank(); }

    static class Failure extends RuntimeException {
        Failure(String status) { super(status); }
    }

    private static String form(Map<String, String> fields) {
        return fields.entrySet().stream().map(e -> e.getKey() + "=" +
                URLEncoder.encode(e.getValue(), StandardCharsets.UTF_8)).collect(Collectors.joining("&"));
    }

    String authorize(String state, String verifier) {
        try {
            String challenge = Base64.getUrlEncoder().withoutPadding().encodeToString(
                    MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
            return "https://accounts.google.com/o/oauth2/v2/auth?" + form(Map.of(
                    "client_id", id, "redirect_uri", CALLBACK, "response_type", "code", "scope", SCOPE,
                    "access_type", "offline", "prompt", "consent select_account", "state", state,
                    "code_challenge_method", "S256", "code_challenge", challenge));
        } catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }

    private HttpRequest.Builder post(String url, Map<String,String> fields) {
        return HttpRequest.newBuilder(URI.create(url)).header("Content-Type","application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(form(fields)));
    }

    JsonNode send(HttpRequest.Builder request) {
        try {
            var reply = http.send(request.timeout(Duration.ofSeconds(15)).build(), HttpResponse.BodyHandlers.ofString());
            // Gateways often return an HTML error page rather than JSON.
            if (reply.statusCode() >= 500 || reply.statusCode() == 429 || reply.statusCode() == 408)
                checkResponse(reply.statusCode(), json.createObjectNode());
            var node = reply.body().isBlank() ? json.createObjectNode() : json.readTree(reply.body());
            checkResponse(reply.statusCode(), node);
            return node;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new Failure("error");
        } catch (java.io.IOException e) {
            throw new Failure("network");
        } catch (tools.jackson.core.JacksonException e) {
            throw new Failure("error");
        }
    }

    static void checkResponse(int status, JsonNode node) {
        if (status >= 500 || status == 408) throw new Failure("network");
        if (status == 401 || (node.path("error").isString() && "invalid_grant".equals(node.path("error").asString())))
            throw new Failure("login");
        if (status == 429 || status == 403) {
            String reason = node.at("/error/errors/0/reason").asString("");
            if ("accessNotConfigured".equals(reason)) throw new Failure("disabled");
            if (status == 429 || reason.toLowerCase(Locale.ROOT).matches(".*(quota|limit).*"))
                throw new Failure("quota");
            throw new Failure("denied");
        }
        if (status == 404) throw new Failure("missing");
        if (status != 200) throw new Failure("error");
    }

    String exchange(String code, String verifier) {
        var response = send(post(TOKEN, Map.of("client_id",id, "client_secret",secret, "code",code,
                "redirect_uri", CALLBACK, "grant_type","authorization_code","code_verifier",verifier)));
        String refresh = response.path("refresh_token").asString("");
        if (refresh.isBlank() || !Arrays.asList(response.path("scope").asString("").split(" ")).contains(SCOPE))
            throw new Failure("login");
        return refresh;
    }

    String refresh(String credential) {
        String token = send(post(TOKEN, Map.of("client_id",id, "client_secret",secret,
                "refresh_token",credential, "grant_type","refresh_token"))).path("access_token").asString("");
        if (token.isBlank()) throw new Failure("login");
        return token;
    }

    void revoke(String credential) {
        send(post("https://oauth2.googleapis.com/revoke", Map.of("token",credential)));
    }

    private JsonNode get(String token, String resource, Map<String,String> params) {
        return send(HttpRequest.newBuilder(URI.create(API + resource + "?" + form(params)))
                .header("Authorization", "Bearer " + token));
    }

    record Playlist(String id, String title) {}
    record Video(String id, String title, String author, String description) {}
    record Shelf(List<Video> videos, int unavailable) {}

    private void pages(String token, String resource, Map<String,String> filter, java.util.function.Consumer<JsonNode> read) {
        var params = new HashMap<>(filter);
        params.put("maxResults","50");
        params.put("part","snippet");
        Set<String> seen = new HashSet<>();
        int size = 0;
        for (int i = 0; i < 100; i++) {
            var response = get(token, resource, params);
            var rows = response.path("items");
            if (!rows.isArray()) throw new Failure("error");
            for (var row : rows) read.accept(row);
            size += rows.size();
            String next = response.path("nextPageToken").asString("");
            if (next.isEmpty()) {
                if (response.at("/pageInfo/totalResults").asInt(size) > size) throw new Failure("partial");
                return;
            }
            if (!seen.add(next)) throw new Failure("partial");
            params.put("pageToken",next);
        }
        throw new Failure("partial");
    }

    List<Playlist> playlists(String token) {
        var choices = new LinkedHashMap<String,Playlist>();
        pages(token,"playlists",Map.of("mine","true","fields","nextPageToken,pageInfo,items(id,snippet/title)"),row -> {
            String key = row.path("id").asString("");
            if (key.matches("[A-Za-z0-9_-]{2,128}") && !Set.of("WL","HL").contains(key))
                choices.put(key,new Playlist(key,row.at("/snippet/title").asString(key)));
        });
        return List.copyOf(choices.values());
    }

    Shelf videos(String token, String key) {
        var videos = new LinkedHashMap<String,Video>();
        int[] unavailable = {0};
        var rows = new HashSet<String>();
        pages(token,"playlistItems", Map.of("playlistId",key,
                "fields","nextPageToken,pageInfo,items(id,snippet(title,description,videoOwnerChannelTitle,resourceId/videoId))"), row -> {
            String rowId = row.path("id").asString("");
            if (rowId.isBlank() || !rows.add(rowId)) throw new Failure("partial");
            var snippet = row.path("snippet");
            String video = snippet.at("/resourceId/videoId").asString("");
            String title = snippet.path("title").asString("");
            String author = snippet.path("videoOwnerChannelTitle").asString("");
            if (!video.matches("[a-zA-Z0-9_-]{11}") || title.isBlank() || author.isBlank()) {
                unavailable[0]++;
                return;
            }
            videos.putIfAbsent(video,new Video(video,title,author,snippet.path("description").asString("")));
        });
        return new Shelf(List.copyOf(videos.values()), unavailable[0]);
    }
}
