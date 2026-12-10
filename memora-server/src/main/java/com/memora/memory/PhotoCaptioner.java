package com.memora.memory;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import javax.imageio.ImageIO;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Semaphore;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@Service
class PhotoCaptioner {
    record Caption(String title, String description) {}
    private final Semaphore slot = new Semaphore(1);
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build();
    private final ObjectMapper json;
    private final URI endpoint;
    private static final Map<String, Object> CAPTION_SCHEMA = Map.of("type", "object",
            "properties", Map.of("title", Map.of("type", "string"), "description", Map.of("type", "string")),
            "additionalProperties", false, "required", List.of("title", "description"));

    PhotoCaptioner(ObjectMapper json, @Value("${spring.ai.ollama.base-url:http://127.0.0.1:11434}") String base) {
        this.json = json;
        this.endpoint = URI.create(base).resolve("/api/generate");
        if (!List.of("localhost", "127.0.0.1", "[::1]").contains(endpoint.getHost())) {
            throw new IllegalArgumentException("Photo analysis requires a loopback Ollama address.");
        }
    }

    Caption describe(byte[] image, String language) {
        if (!slot.tryAcquire()) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        try {
            String prompt = "zh".equals(language)
                    ? "用简体中文填写 JSON。title 是简短标题。description 用一句话描述照片中的主体和可见特征。描述结尾用括号附上主体的英文名称以便搜索。"
                    : "Return JSON in English. Give the visible subject a short title and describe its appearance in one short sentence. End the description with the Simplified Chinese name of the main subject in parentheses for bilingual search.";
            var result = json.readTree(generate(Map.of("model", "qwen3-vl:2b", "stream", false,
                    "format", CAPTION_SCHEMA, "think", false, "prompt", prompt,
                    "images", List.of(preview(image)), "options", Map.of("temperature", 0, "num_thread", 8, "num_predict", 768))));
            String title = result.path("title").asString("").strip();
            String description = result.path("description").asString("").strip();
            if (title.isBlank() || description.isBlank()) throw new IOException("Incomplete photo caption");
            if (title.length() > 120) title = title.substring(0, Character.isHighSurrogate(title.charAt(119)) ? 119 : 120).strip();
            return new Caption(title, ("zh".equals(language) ? "照片：" : "Photo: ") + description);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Local photo analysis interrupted", e);
        } catch (Exception e) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Local photo analysis unavailable", e);
        } finally {
            slot.release();
        }
    }

    private static String preview(byte[] original) throws IOException {
        try (var stream = ImageIO.createImageInputStream(new ByteArrayInputStream(original))) {
            var reader = ImageIO.getImageReaders(stream).next();
            try {
                reader.setInput(stream);
                int longest = Math.max(reader.getWidth(0), reader.getHeight(0));
                int step = Math.max(1, (longest + 767) / 768);
                var options = reader.getDefaultReadParam();
                options.setSourceSubsampling(step, step, 0, 0);
                var bytes = new ByteArrayOutputStream();
                ImageIO.write(reader.read(0, options), "png", bytes);
                return Base64.getEncoder().encodeToString(bytes.toByteArray());
            } finally {
                reader.dispose();
            }
        }
    }

    private String generate(Map<String, Object> body) throws Exception {
        var request = HttpRequest.newBuilder(endpoint).timeout(Duration.ofSeconds(540))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))).build();
        var reply = client.send(request, HttpResponse.BodyHandlers.ofString());
        if (reply.statusCode() != 200) throw new java.io.IOException("Local inference HTTP " + reply.statusCode());
        String result = json.readTree(reply.body()).path("response").asString("").strip();
        if (result.isEmpty()) throw new java.io.IOException("Empty model response");
        return result;
    }
}
