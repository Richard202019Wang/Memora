package com.memora.assistant;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
class ChatWarmup {
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
    private final HttpRequest request;
    private long nextAttempt;

    ChatWarmup(ObjectMapper json, @Value("${spring.ai.ollama.base-url:http://127.0.0.1:11434}") String base,
               @Value("${spring.ai.ollama.chat.model:qwen2.5:3b}") String model) {
        var body = Map.of("model", model, "stream", false, "keep_alive", "5m",
                "options", Map.of("num_ctx",4096,"num_thread",8));
        request = HttpRequest.newBuilder(URI.create(base).resolve("/api/generate"))
                .timeout(Duration.ofSeconds(90)).header("Content-Type","application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))).build();
    }

    synchronized void start() {
        long now = System.currentTimeMillis();
        if (now < nextAttempt) return;
        nextAttempt = now + Duration.ofMinutes(3).toMillis();
        client.sendAsync(request, HttpResponse.BodyHandlers.discarding());
    }
}
