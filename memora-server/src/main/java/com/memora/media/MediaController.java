package com.memora.media;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import com.memora.account.Accounts;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

/** Make an editable text preview. Only the normal note save persists user data. */
@RestController
@RequestMapping("/api/v1/media")
class MediaController {
    private static final int MAX_WAVE_BYTES = 44 + 90 * 32000;
    private final Semaphore available = new Semaphore(1);
    private final Accounts accounts;
    private final Path pdf;
    private final Path whisper;
    private final Path model;

    MediaController(Accounts accounts, @Value("${memora.media.directory:../.memora-media}") String directory) {
        this.accounts = accounts;
        Path root = Path.of(directory).toAbsolutePath().normalize();
        pdf = root.resolve("media-pdf");
        whisper = root.resolve("whisper-cli");
        model = root.resolve("ggml-base.bin");
    }

    record Capabilities(boolean pdf, boolean voice) {}
    record Preview(String text) {}

    @GetMapping
    Capabilities capabilities(Authentication auth) {
        accounts.requireUsername(auth);
        return new Capabilities(Files.isRegularFile(pdf) && Files.isExecutable(pdf),
                Files.isRegularFile(whisper) && Files.isExecutable(whisper) && Files.isRegularFile(model));
    }

    @PostMapping(value = "/{kind:pdf|voice}", consumes = "multipart/form-data")
    Preview preview(Authentication auth, @PathVariable String kind, @RequestPart("file") MultipartFile file) {
        var tools = capabilities(auth);
        boolean voice = kind.equals("voice");
        if (file.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        if (file.getSize() > (voice ? MAX_WAVE_BYTES : 10 * 1024 * 1024)) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
        }
        if (!available.tryAcquire()) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        try {
            byte[] input = file.getBytes();
            if (voice) validateWave(input);
            else if (input.length < 5 || !Arrays.equals(input, 0, 5, "%PDF-".getBytes(StandardCharsets.US_ASCII), 0, 5)) {
                throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
            }
            if (!(voice ? tools.voice() : tools.pdf())) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
            var command = voice ? List.of(whisper.toString(), "-m", model.toString(), "-ng", "-t", "3",
                    "-l", "auto", "-nt", "-np", "-otxt", "-of", "-", "-f", "-") : List.of(pdf.toString());
            return convert(command, input, voice);
        } catch (IOException | ExecutionException e) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        } catch (TimeoutException e) {
            throw new ResponseStatusException(HttpStatus.GATEWAY_TIMEOUT);
        } finally {
            available.release();
        }
    }

    // Accept only the browser's canonical 16 kHz mono PCM layout, bounded to 90 seconds.
    static void validateWave(byte[] input) {
        var audio = ByteBuffer.wrap(input).order(ByteOrder.LITTLE_ENDIAN);
        if (input.length < 46 || input.length > MAX_WAVE_BYTES || input.length % 2 != 0
                || audio.getInt(0) != 0x46464952 || audio.getInt(4) != input.length - 8
                || audio.getInt(8) != 0x45564157 || audio.getInt(12) != 0x20746d66 || audio.getInt(16) != 16
                || audio.getShort(20) != 1 || audio.getShort(22) != 1 || audio.getInt(24) != 16000
                || audio.getInt(28) != 32000 || audio.getShort(32) != 2 || audio.getShort(34) != 16
                || audio.getInt(36) != 0x61746164 || audio.getInt(40) != input.length - 44) {
            throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        }
        for (int i = 44; i < input.length; i += 2) {
            if (Math.abs((int) audio.getShort(i)) > 32) return;
        }
        throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_CONTENT);
    }

    private Preview convert(List<String> command, byte[] input, boolean voice)
            throws IOException, InterruptedException, ExecutionException, TimeoutException {
        var builder = new ProcessBuilder(command).redirectError(ProcessBuilder.Redirect.DISCARD);
        builder.environment().clear();
        var process = builder.start();
        try {
            // Feed stdin concurrently so a stalled parser cannot block the timeout.
            var send = new FutureTask<Void>(() -> {
                try (var sink = process.getOutputStream()) { sink.write(input); }
                return null;
            });
            var read = new FutureTask<byte[]>(() -> {
                try (var stream = process.getInputStream()) { return stream.readNBytes(40001); }
            });
            Thread.startVirtualThread(send);
            Thread.startVirtualThread(read);
            if (!process.waitFor(voice ? 55 : 15, TimeUnit.SECONDS)) throw new TimeoutException();
            if (!voice && process.exitValue() == 2) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
            if (process.exitValue() != 0) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_CONTENT);
            send.get(1, TimeUnit.SECONDS);
            var result = new String(read.get(1, TimeUnit.SECONDS), StandardCharsets.UTF_8).strip();
            if (result.isEmpty() || result.indexOf('\0') >= 0) {
                throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_CONTENT);
            }
            if (result.length() > 10000) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
            return new Preview(result);
        } finally {
            if (process.isAlive()) process.destroyForcibly();
        }
    }
}
