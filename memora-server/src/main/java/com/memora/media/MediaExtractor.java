package com.memora.media;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Semaphore;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** Derive searchable passages locally while preserving each original as uploaded. */
@Service
public final class MediaExtractor {
    static final int MAX_FILE = 30 * 1024 * 1024;
    static final int MAX_CHARACTERS = 100_000;
    private static final int MAX_PCM = 600 * 32_000;
    private static final ObjectMapper JSON = new ObjectMapper();
    private final Semaphore localTool = new Semaphore(1);
    private final Path pdf;
    private final Path whisper;
    private final Path model;
    private final Path decoder;
    private final ArticleReader articles = new ArticleReader();

    public MediaExtractor(@Value("${memora.media.directory:../.memora-media}") String directory) {
        Path root = Path.of(directory).toAbsolutePath().normalize();
        pdf = root.resolve("media-pdf");
        whisper = root.resolve("whisper-cli");
        model = root.resolve("ggml-base.bin");
        decoder = root.resolve("ffmpeg");
    }

    /** Page and paragraph numbers start at one. An audio position is in milliseconds. */
    public record Segment(int position, String text) {}

    public record Extraction(String title, List<Segment> segments) {
        public Extraction { segments = List.copyOf(segments); }
        public String text() { return segments.stream().map(Segment::text).collect(Collectors.joining("\n\n")); }

        /** An extractive lead, without another model call or generated claims. */
        public String summary() {
            String lead = segments.stream().map(Segment::text).filter(s -> !s.equalsIgnoreCase(title))
                    .limit(2).collect(Collectors.joining(" "));
            if (lead.codePointCount(0, lead.length()) <= 280) return lead;
            return lead.substring(0, lead.offsetByCodePoints(0, 279)).stripTrailing() + "…";
        }
    }

    boolean pdfInstalled() { return Files.isExecutable(pdf) && Files.isRegularFile(pdf); }
    boolean voiceInstalled() { return Files.isExecutable(whisper) && Files.isRegularFile(model); }

    /** Keep the original anchor for reopening. Only the outgoing request drops the fragment. */
    public String validateUrl(String input) { return ArticleReader.validate(input).toASCIIString(); }
    public Extraction web(String url) { return articles.read(url); }

    public void validatePdf(byte[] original) {
        checkSize(original);
        if (!matches(original, 0, "%PDF-")) throw failure(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
    }

    public Extraction pdf(byte[] original) {
        return pdf(original, false);
    }

    Extraction pdf(byte[] original, boolean preview) {
        validatePdf(original);
        if (!pdfInstalled()) throw failure(HttpStatus.SERVICE_UNAVAILABLE);
        if (!localTool.tryAcquire()) throw failure(HttpStatus.TOO_MANY_REQUESTS);
        try {
            byte[] raw = convert(List.of(pdf.toString(), "--pages"), original, 700_000, 30);
            JsonNode result = parse(raw);
            if (preview && result.path("pages").size() > 30) throw failure(HttpStatus.PAYLOAD_TOO_LARGE);
            return pages(result);
        } finally {
            localTool.release();
        }
    }

    static Extraction pages(JsonNode result) {
        var pages = result.path("pages");
        if (!pages.isArray() || pages.size() > 100) throw failure(HttpStatus.UNPROCESSABLE_CONTENT);
        var segments = new ArrayList<Segment>();
        for (int index = 0; index < pages.size(); index++) add(segments, index + 1, pages.get(index));
        return checked(segments);
    }

    public String audioType(byte[] original) {
        checkSize(original);
        if (original.length < 12) throw failure(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        if (matches(original, 0, "RIFF") && matches(original, 8, "WAVE")) return "audio/wav";
        if (matches(original, 4, "ftyp") && (matches(original, 8, "M4A ") ||
                matches(original, 8, "mp4") || matches(original, 8, "iso"))) return "audio/mp4";
        if (ByteBuffer.wrap(original).getInt() == 0x1a45dfa3 &&
                new String(original, 0, Math.min(256, original.length), StandardCharsets.ISO_8859_1)
                        .contains("webm")) return "audio/webm";
        if (matches(original, 0, "OggS")) return "audio/ogg";
        if (matches(original, 0, "ID3") || (original[0] == -1 && (original[1] & 0xe6) == 0xe2)) {
            return "audio/mpeg";
        }
        throw failure(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
    }

    public Extraction voice(byte[] original) {
        String type = audioType(original);
        if (!voiceInstalled()) throw failure(HttpStatus.SERVICE_UNAVAILABLE);
        if (!localTool.tryAcquire()) throw failure(HttpStatus.TOO_MANY_REQUESTS);
        try {
            byte[] wave = canonicalWave(original) ? original : decode(original, type);
            checkWave(wave);
            var command = List.of(whisper.toString(), "-m", model.toString(), "-ng", "-t", "3",
                    "-l", "auto", "-np", "-oj", "-of", "-", "-f", "-");
            byte[] raw = convert(command, wave, 2_000_000, 240);
            return transcript(parse(raw), Math.max(1, (wave.length - 44) / 32));
        } finally {
            localTool.release();
        }
    }

    static Extraction transcript(JsonNode result, int durationMs) {
        var lines = result.path("transcription");
        if (!lines.isArray() || lines.size() > 3_000) throw failure(HttpStatus.UNPROCESSABLE_CONTENT);
        var segments = new ArrayList<Segment>();
        int previous = -1;
        for (var line : lines) {
            var from = line.path("offsets").path("from");
            if (!from.isIntegralNumber() || !from.canConvertToInt()) throw failure(HttpStatus.UNPROCESSABLE_CONTENT);
            int start = from.intValue();
            if (start < 0 || start < previous || start >= durationMs) throw failure(HttpStatus.UNPROCESSABLE_CONTENT);
            add(segments, start, line.path("text"));
            previous = start;
        }
        return checked(segments);
    }

    private static void add(List<Segment> segments, int position, JsonNode node) {
        if (!node.isString()) throw failure(HttpStatus.UNPROCESSABLE_CONTENT);
        String text = node.stringValue().replace('\0', ' ').strip();
        if (!text.isBlank()) segments.add(new Segment(position, text));
    }

    private static Extraction checked(List<Segment> segments) {
        if (segments.isEmpty()) throw failure(HttpStatus.UNPROCESSABLE_CONTENT);
        if (segments.stream().mapToInt(s -> s.text().length()).sum() > MAX_CHARACTERS) {
            throw failure(HttpStatus.PAYLOAD_TOO_LARGE);
        }
        return new Extraction("", segments);
    }

    private static boolean matches(byte[] bytes, int offset, String tag) {
        if (offset + tag.length() > bytes.length) return false;
        for (int i = 0; i < tag.length(); i++) if (bytes[offset + i] != tag.charAt(i)) return false;
        return true;
    }

    private static void checkSize(byte[] input) {
        if (input == null || input.length == 0) throw failure(HttpStatus.BAD_REQUEST);
        if (input.length > MAX_FILE) throw failure(HttpStatus.PAYLOAD_TOO_LARGE);
    }

    // Permit only the selected demuxer and the supplied stream. The seekable cache
    // handles M4A files with metadata at the end. Offline decoders receive no file paths.
    private byte[] decode(byte[] original, String type) {
        if (!Files.isExecutable(decoder)) throw failure(HttpStatus.SERVICE_UNAVAILABLE);
        String demuxer = switch (type) {
            case "audio/mp4" -> "mov";
            case "audio/wav" -> "wav";
            case "audio/webm" -> "matroska";
            case "audio/ogg" -> "ogg";
            case "audio/mpeg" -> "mp3";
            default -> throw failure(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        };
        var command = List.of(decoder.toString(), "-hide_banner", "-loglevel", "error", "-nostdin",
                "-threads", "1", "-protocol_whitelist", "pipe,cache", "-read_ahead_limit", "-1",
                "-f", demuxer, "-i", "cache:pipe:0", "-map", "0:a:0", "-vn", "-sn", "-dn",
                "-ac", "1", "-ar", "16000", "-f", "s16le", "pipe:1");
        byte[] pcm = convert(command, original, MAX_PCM, 30);
        var wave = ByteBuffer.allocate(44 + pcm.length).order(ByteOrder.LITTLE_ENDIAN);
        wave.putInt(0x46464952).putInt(36 + pcm.length).putInt(0x45564157).putInt(0x20746d66)
                .putInt(16).putShort((short) 1).putShort((short) 1).putInt(16_000).putInt(32_000)
                .putShort((short) 2).putShort((short) 16).putInt(0x61746164).putInt(pcm.length).put(pcm);
        return wave.array();
    }

    private static boolean canonicalWave(byte[] input) {
        var audio = ByteBuffer.wrap(input).order(ByteOrder.LITTLE_ENDIAN);
        return input.length >= 46 && input.length % 2 == 0
                && audio.getInt(0) == 0x46464952 && audio.getInt(4) == input.length - 8
                && audio.getInt(8) == 0x45564157 && audio.getInt(12) == 0x20746d66 && audio.getInt(16) == 16
                && audio.getShort(20) == 1 && audio.getShort(22) == 1 && audio.getInt(24) == 16000
                && audio.getInt(28) == 32000 && audio.getShort(32) == 2 && audio.getShort(34) == 16
                && audio.getInt(36) == 0x61746164 && audio.getInt(40) == input.length - 44;
    }

    static void checkWave(byte[] input) {
        if (input.length > 44 + MAX_PCM) throw failure(HttpStatus.PAYLOAD_TOO_LARGE);
        if (!canonicalWave(input)) throw failure(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        var pcm = ByteBuffer.wrap(input).order(ByteOrder.LITTLE_ENDIAN);
        for (int i = 44; i < input.length; i += 2) {
            if (Math.abs((int) pcm.getShort(i)) > 32) return;
        }
        throw failure(HttpStatus.UNPROCESSABLE_CONTENT);
    }

    private static byte[] convert(List<String> command, byte[] input, int maxBytes, int seconds) {
        var result = MediaProcess.run(command, input, maxBytes, seconds);
        if (result.exit() == 2) throw failure(HttpStatus.PAYLOAD_TOO_LARGE);
        if (result.exit() != 0) throw failure(HttpStatus.UNPROCESSABLE_CONTENT);
        return result.bytes();
    }

    private static JsonNode parse(byte[] raw) {
        try {
            JsonNode node = JSON.readTree(raw);
            if (node == null || !node.isObject()) throw failure(HttpStatus.UNPROCESSABLE_CONTENT);
            return node;
        } catch (JacksonException e) {
            throw failure(HttpStatus.UNPROCESSABLE_CONTENT);
        }
    }

    private static ResponseStatusException failure(HttpStatus status) {
        return new ResponseStatusException(status);
    }
}
