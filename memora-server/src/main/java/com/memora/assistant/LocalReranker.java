package com.memora.assistant;

import com.memora.ops.LocalTracing.Call;
import io.opentelemetry.context.Context;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/** Optional, process-local cross-encoder. Scores guide review but never remove candidates. */
@Component
class LocalReranker {
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(LocalReranker.class);
    private final ObjectMapper json;
    private final Path directory;
    private final Path script;
    private final boolean enabled;
    private Process worker;

    LocalReranker(ObjectMapper json,
                  @Value("${memora.reranker.directory:../.memora-reranker}") String directory,
                  @Value("${memora.reranker.script:../scripts/rerank.py}") String script,
                  @Value("${memora.reranker.enabled:true}") boolean enabled) {
        this.json = json;
        this.directory = Path.of(directory).toAbsolutePath().normalize();
        this.script = Path.of(script).toAbsolutePath().normalize();
        this.enabled = enabled;
    }

    @PostConstruct
    synchronized void start() {
        Path python = directory.resolve("venv/bin/python");
        if (!enabled || !Files.isExecutable(python) || !Files.isRegularFile(script)) {
            log.info("Local reranking disabled or not installed. Keeping retrieval order.");
            return;
        }
        try {
            worker = new ProcessBuilder(python.toString(), "-I", "-X", "utf8", script.toString())
                    .directory(directory.toFile()).redirectError(ProcessBuilder.Redirect.DISCARD).start();
            if (!"ready".equals(timed(() -> worker.inputReader(StandardCharsets.UTF_8).readLine(), 10))) {
                throw new IOException("Reranker startup failed");
            }
            log.info("Local BGE reranker ready");
        } catch (IOException | TimeoutException failure) {
            disable();
        }
    }

    private static <T> T timed(Callable<T> operation, int seconds) throws IOException, TimeoutException {
        Callable<T> timed = () -> Call.RERANK.trace(operation::call);
        var task = new FutureTask<>(Context.current().wrap(timed));
        Thread.startVirtualThread(task);
        try {
            return task.get(seconds, TimeUnit.SECONDS);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IOException(interrupted);
        } catch (ExecutionException failed) {
            throw new IOException(failed.getCause());
        } finally {
            task.cancel(true);
        }
    }

    synchronized List<NoteIndex.Hit> rank(String question, List<NoteIndex.Hit> hits) {
        if (worker == null || hits.isEmpty()) return hits;
        long start = System.nanoTime();
        var scores = new ArrayList<Double>(hits.size());
        try {
            for (int i = 0; i < hits.size(); i += 8) {
                var batch = hits.subList(i, Math.min(i + 8, hits.size()));
                var passages = batch.stream().map(hit -> hit.title() + "\n" + hit.excerpt()).toList();
                var request = json.writeValueAsString(Map.of("question", question, "passages", passages));
                Process active = worker;
                String line = timed(() -> {
                    var writer = active.outputWriter(StandardCharsets.UTF_8);
                    writer.write(request);
                    writer.newLine();
                    writer.flush();
                    return active.inputReader(StandardCharsets.UTF_8).readLine();
                }, 3);
                if (line == null) throw new IOException("Missing response");
                var values = json.readTree(line);
                if (!values.isArray() || values.size() != batch.size()) throw new IOException("Invalid score count");
                for (var value : values) {
                    if (!value.isNumber() || !Double.isFinite(value.asDouble())) throw new IOException("Invalid score");
                    scores.add(value.asDouble());
                }
            }
            log.debug("Recall rerank: candidates={}, wall={}ms", hits.size(), (System.nanoTime() - start) / 1_000_000);
            return order(hits, scores);
        } catch (TimeoutException | IOException | tools.jackson.core.JacksonException failure) {
            disable();
            return hits;
        }
    }

    static List<NoteIndex.Hit> order(List<NoteIndex.Hit> hits, List<Double> scores) {
        return java.util.stream.IntStream.range(0, hits.size()).boxed()
                .sorted(Comparator.<Integer>comparingDouble(scores::get).reversed())
                .map(hits::get).toList();
    }

    private void disable() {
        close();
        log.warn("Local reranker unavailable. Keeping all candidates in retrieval order until restart.");
    }

    @PreDestroy
    synchronized void close() {
        if (worker != null) worker.destroyForcibly();
        worker = null;
    }
}
