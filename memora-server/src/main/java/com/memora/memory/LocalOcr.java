package com.memora.memory;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;
import java.io.ByteArrayInputStream;
import java.util.concurrent.TimeUnit;
import javax.imageio.ImageIO;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@Service
public class LocalOcr {
    public record Image(String type, byte[] bytes, String text, String language) {
        public Image(String type, byte[] bytes, String text) { this(type, bytes, text, null); }
    }

    public Image read(MultipartFile file, String language) {
        if (file.isEmpty() || file.getSize() > 10 * 1024 * 1024) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
        }
        try {
            byte[] bytes = file.getBytes();
            return new Image(imageType(bytes), bytes, "", language);
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_CONTENT, "Invalid image", e);
        }
    }

    String recognize(byte[] bytes) throws IOException {
        Path dir = Files.createTempDirectory("memora-ocr-");
        Path input = dir.resolve("image");
        try {
            Files.write(input, bytes);
            return recognize(input, dir);
        } finally {
            Files.deleteIfExists(input);
            Files.deleteIfExists(dir.resolve("out.txt"));
            Files.deleteIfExists(dir);
        }
    }

    private String imageType(byte[] input) throws IOException {
        try (var stream = ImageIO.createImageInputStream(new ByteArrayInputStream(input))) {
            var readers = ImageIO.getImageReaders(stream);
            if (readers.hasNext()) {
                var reader = readers.next();
                try {
                    reader.setInput(stream);
                    var name = reader.getFormatName().toLowerCase(Locale.ROOT);
                    if (name.equals("jpeg") || name.equals("png")) {
                        if ((long) reader.getWidth(0) * reader.getHeight(0) > 24_000_000) {
                            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
                        }
                        // Decode a subsampled preview to reject broken payloads before saving.
                        var settings = reader.getDefaultReadParam();
                        settings.setSourceSubsampling(8, 8, 0, 0);
                        reader.read(0, settings);
                        return "image/" + name;
                    }
                } catch (IOException e) {
                    throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_CONTENT, "Invalid image", e);
                } finally {
                    reader.dispose();
                }
            }
        }
        throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
    }

    private String recognize(Path input, Path dir) throws IOException {
        var builder = new ProcessBuilder("tesseract", input.toString(), dir.resolve("out").toString(),
                "-l", "chi_sim+eng", "--psm", "11");
        builder.environment().put("OMP_THREAD_LIMIT", "2");
        builder.redirectError(ProcessBuilder.Redirect.DISCARD);
        builder.redirectOutput(ProcessBuilder.Redirect.DISCARD);
        var process = builder.start();
        try {
            if (!process.waitFor(45, TimeUnit.SECONDS)) {
                throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Recognition timed out");
            }
            if (process.exitValue() != 0) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_CONTENT);
            var output = dir.resolve("out.txt");
            if (Files.size(output) > 150_000) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
            String result = Files.readString(output).replace("\u0000", "").strip()
                    .replaceAll("(?<=\\p{IsHan})[ \\t]+(?=\\p{IsHan})", "");
            if (result.length() > 24_000) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
            return result;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        } finally {
            process.destroyForcibly();
        }
    }
}
