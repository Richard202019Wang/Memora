# Phase 19 · Local OpenTelemetry and Grafana Tempo

Developers can inspect a request in the [local trace dashboard](http://127.0.0.1:13000/d/memora-trace/memora-trace) on the host. The notebook has no monitoring controls. This separate dashboard and the [metrics dashboard](grafana.md) are read-only.

## Worked example

This synthetic notebook contains eight notes. The question “When is my pottery workshop?” returns a citation to the ceramics class. The notebook shows the answer, its source and feedback controls.

![A cited answer in the Memora notebook](images/ask.png)

The API request took 3.30 seconds. Retrieval used 366 ms, including 157 ms for embedding. Ranking took 1.60 seconds and reading took 1.31 seconds. In this run the reranker took more time than the model reading the selected notes. The chart shows a single request on a development machine. Different notebooks and model states will produce different results.

![Grafana timeline with eleven nested operations for the ceramics question](images/trace.png)

## Enable on this Mac

1. Set up the existing [Prometheus token](monitoring.md) once and leave Grafana enabled. Use Docker Desktop on a trusted Mac.
2. Set `MEMORA_TRACING_ENABLED=true` on one line in the private repository-root `.env` file. For a single launch, prefix the command instead, as shown below.
3. Stop the previous Java instance and start Memora. Wait for the Grafana ready message. Use the check commands in another terminal from the same directory.

```sh
MEMORA_TRACING_ENABLED=true ./start.sh
```

```sh
python3 scripts/check-grafana.py
python3 scripts/check-tracing.py
```

Tracing is off by default. The launcher uses the [tracing overlay](../compose.trace.yaml) when enabled. It starts a single Tempo process, checks readiness, and adds a Tempo data source and a trace panel to Grafana. A failed Tempo start leaves the metrics dashboard available and disables exports for that launch. The first use downloads a pinned Tempo image. The Grafana container may be recreated when changing overlays.

For manual setup with the metrics token configured, run the following commands before starting Java with `MEMORA_TRACING_ENABLED=true`. Keep the last Compose file in later Grafana startup commands.

```sh
docker compose -f compose.yaml -f compose.monitor.yaml -f compose.trace.yaml up -d --wait prometheus tempo grafana
python3 scripts/check-tracing.py
```

## Inspect an individual request

1. Open the browser’s developer tools on the Mac and select **Network** before asking the question.
2. Select the last `POST /api/v1/assistant/stream` for the question. The native client uses `POST /api/v1/assistant`. Copy the `X-Memora-Trace` response header, or find the matching `trace=` value in the assistant timing log.
3. Paste the 32-character hexadecimal ID into **Trace ID** on the [trace dashboard](http://127.0.0.1:13000/d/memora-trace/memora-trace) and press Enter. Allow a refresh cycle for batched export. A hyphenated UUID indicates log correlation only, with tracing disabled.
4. Compare the lengths of the rows below. A retry while indexing has its own ID.

| Timeline row | What it measures |
| --- | --- |
| `memora.api.ask` | Server time for one question request. Retries while indexing have separate IDs. |
| `memora.assistant.feedback` | Looking for a reusable correction. |
| `memora.assistant.retrieval` | Finding candidate evidence, including query embedding where needed. |
| `memora.assistant.ranking` | Ordering evidence before reading. |
| `memora.assistant.reading`, `verify`, `full_scan` | Reading, validation or an explicit whole-notebook scan when those paths run. |
| `memora.ollama.*`, `memora.postgres.search`, `memora.reranker.score`, `memora.redis.*` | Time inside selected client calls, measured by Spring Boot. |

Child bars are part of their parent. For example, a 300 ms embedding bar inside a 400 ms retrieval bar accounts for 300 of the 400 ms. Concurrent work can overlap. Cache hits or alternate paths may skip operations. Background indexing, device rendering and network transit to the phone are outside this trace. A streaming failure can mark a trace as an error even after HTTP 200.

For a repeatable test with synthetic notes, enable tracing on a [disposable preview](../scripts/e2e/README.md) and run

```sh
id=$(node scripts/e2e/trace.cjs --require-tracing) &&
python3 scripts/check-tracing.py "$id" --assistant
```

The check fetches exactly one ID through the Grafana data source, verifies the service, root and linked spans, then prints durations and a dashboard link. Omit `--assistant` to check another API request. The no-argument check covers Tempo readiness and viewer provisioning only.

## Resource and privacy limits

- Only fixed operation labels, random IDs, timing, response status, error status and a truncation flag should reach Tempo. The SDK does not attach questions, answers, note IDs, emails, URLs, SQL, request bodies, exception messages or client-supplied trace context. Code is in [LocalTracing](../memora-server/src/main/java/com/memora/ops/LocalTracing.java).
- Keep the Mac and its Docker network trusted. Local processes can submit spans to `127.0.0.1:14318` and read traces through `127.0.0.1:13200` or Grafana on `127.0.0.1:13000`. The viewer has no per-account isolation. Usage patterns and timestamps are visible. Never publish these ports or forward them through a phone gateway.
- The launcher sends OTLP over HTTP to `http://127.0.0.1:14318/v1/traces`. Direct Java launches also accept `MEMORA_OTLP_ENDPOINT` with another loopback port. No external collector, cloud service or model is required for export.
- The queue holds 512 spans, with batches of up to 64 on a one-second schedule. Export has a two-second HTTP timeout and no retries. A slow collector or full queue can lose spans. The first 128 instrumented client calls are traced per request. Additional calls still execute and set `memora.calls.truncated` on the root.
- Tempo has a 384 MiB container limit and a 96 MiB temporary trace filesystem. The block retention target is six hours, with periodic cleanup. Storage can fill earlier under heavy use. Restarting Tempo clears the local traces. Use the logs for correlation when data is missing.

## Disable

Remove the tracing setting or change it to `false`, then restart Memora normally to disable the exporter and restore the metrics-only dashboard configuration. Stop the separate collector to release memory and clear its temporary storage.

```sh
docker compose -f compose.yaml -f compose.monitor.yaml -f compose.trace.yaml stop tempo
```

See the [Tempo configuration reference](https://grafana.com/docs/tempo/latest/configuration/) and [trace lookup API](https://grafana.com/docs/tempo/latest/api_docs/) for details.
