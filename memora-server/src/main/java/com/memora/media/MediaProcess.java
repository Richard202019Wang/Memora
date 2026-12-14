package com.memora.media;

import java.io.IOException;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** Bounded standard I/O. Private content and URLs are never process arguments or log messages. */
final class MediaProcess {
    record Result(int exit, byte[] bytes) {}

    static Result run(List<String> command, byte[] input, int limit, int seconds) {
        var builder = new ProcessBuilder(command).redirectError(ProcessBuilder.Redirect.DISCARD);
        builder.environment().clear();
        Process process = null;
        try {
            process = builder.start();
            return communicate(process, input, limit, seconds);
        } catch (IOException | ExecutionException e) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        } catch (TimeoutException e) {
            throw new ResponseStatusException(HttpStatus.GATEWAY_TIMEOUT);
        } finally {
            if (process != null && process.isAlive()) process.destroyForcibly();
        }
    }

    private static Result communicate(Process process, byte[] input, int limit, int seconds)
            throws ExecutionException, InterruptedException, TimeoutException {
        var send = new FutureTask<Void>(() -> {
            try (var sink = process.getOutputStream()) { sink.write(input); }
            return null;
        });
        var read = new FutureTask<byte[]>(() -> {
            try (var stream = process.getInputStream()) {
                byte[] result = stream.readNBytes(limit + 1);
                if (result.length > limit) process.destroyForcibly();
                return result;
            }
        });
        Thread.startVirtualThread(send);
        Thread.startVirtualThread(read);
        if (!process.waitFor(seconds, TimeUnit.SECONDS)) throw new TimeoutException();
        byte[] bytes = read.get(2, TimeUnit.SECONDS);
        if (bytes.length > limit) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
        if (process.exitValue() == 0) send.get(2, TimeUnit.SECONDS);
        return new Result(process.exitValue(), bytes);
    }

    private MediaProcess() {}
}
