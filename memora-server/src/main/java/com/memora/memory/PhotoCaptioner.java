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
    record Caption(String title, String description, String alternateTitle, String alternateDescription) {}
    private final Semaphore slot = new Semaphore(1);
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build();
    private final ObjectMapper json;
    private final URI endpoint;
    private final String translationModel;
    private static final Map<String, Object> CAPTION_SCHEMA = Map.of("type", "object",
            "properties", Map.of("titleEn", Map.of("type", "string"), "descriptionEn", Map.of("type", "string"),
                    "titleZh", Map.of("type", "string"), "descriptionZh", Map.of("type", "string")),
            "additionalProperties", false, "required", List.of("titleEn", "descriptionEn", "titleZh", "descriptionZh"));

    PhotoCaptioner(ObjectMapper json, @Value("${spring.ai.ollama.base-url:http://127.0.0.1:11434}") String base,
                   @Value("${spring.ai.ollama.chat.model:qwen3:4b-instruct}") String translationModel) {
        this.json = json;
        this.translationModel = translationModel;
        this.endpoint = URI.create(base).resolve("/api/generate");
        if (!List.of("localhost", "127.0.0.1", "[::1]").contains(endpoint.getHost())) {
            throw new IllegalArgumentException("Photo analysis requires a loopback Ollama address.");
        }
    }

    Caption describe(byte[] image, String language) {
        if (!slot.tryAcquire()) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        try {
            String instruction = "Caption the visible subjects only. Give the same short title and one short factual sentence "
                    + "in English (titleEn, descriptionEn) and Simplified Chinese (titleZh, descriptionZh). Avoid guessing names.";
            // The pinned Qwen vision model can otherwise spend its output budget on deliberation.
            String prompt = "<|im_start|>user\n[img-0]\n" + instruction
                    + "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n";
            var result = json.readTree(generate(Map.of("model", "qwen3-vl:2b", "stream", false, "keep_alive", "5m",
                    "format", CAPTION_SCHEMA, "raw", true, "prompt", prompt,
                    "images", List.of(preview(image)), "options", Map.of("temperature", 0, "num_thread", 8, "num_predict", 320))));
            String titleEn = result.path("titleEn").asString("").strip();
            String titleZh = result.path("titleZh").asString("").strip();
            String en = result.path("descriptionEn").asString("").strip();
            String zh = result.path("descriptionZh").asString("").strip();
            validate(titleEn, en, "en");
            validate(titleZh, zh, "zh");
            return language.equals("zh") ? new Caption(titleZh, "照片：" + zh, titleEn, en)
                    : new Caption(titleEn, "Photo: " + en, titleZh, zh);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Local photo analysis interrupted", e);
        } catch (Exception e) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Local photo analysis unavailable", e);
        } finally {
            slot.release();
        }
    }

    Caption translate(String title, String description, String target) throws Exception {
        String language = target.equals("zh") ? "Simplified Chinese" : "English";
        String prompt = "Translate the supplied photo title and caption to " + language
                + ". Preserve their meaning. Return JSON containing title and description. Input: "
                + json.writeValueAsString(Map.of("title", title, "description", description));
        var schema = Map.of("type", "object", "properties", Map.of("title", Map.of("type", "string"),
                "description", Map.of("type", "string")), "required", List.of("title", "description"));
        var result = json.readTree(generate(Map.of("model", translationModel, "stream", false,
                "prompt", prompt, "format", schema, "options", Map.of("temperature", 0, "num_thread", 8, "num_predict", 256))));
        String translatedTitle = result.path("title").asString("").strip();
        String translatedDescription = result.path("description").asString("").strip();
        validate(translatedTitle, translatedDescription, target);
        return new Caption(title, description, translatedTitle, translatedDescription);
    }

    private static void validate(String title, String description, String language) throws IOException {
        String script = language.equals("zh") ? "\\p{IsHan}" : "[A-Za-z]";
        var expectedScript = java.util.regex.Pattern.compile(script);
        if (title.length() > 120 || !expectedScript.matcher(title).find() || !expectedScript.matcher(description).find()) {
            throw new IOException("Incomplete localized caption");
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
