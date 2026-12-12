# Phase 8 · Request timing and local Prometheus

See the [Phase 14 Grafana dashboard](grafana.md) for visualizations of these metrics. For a single question, enable [Phase 19 tracing](tracing.md), ask on the Mac and choose **View trace**. The link only contains the ID for that response.

Memora assigns an opaque `X-Memora-Trace` response header to each API request. In browser developer tools, open Network, select the `assistant/stream` request and copy that header. Find the ID in the Java console. The entries for the same request show the feedback lookup, candidate retrieval (including embedding), ranking, reading and applying a correction when present. A cache hit can skip stages. Full scans report their combined duration. Times describe the server. A browser can send several requests while it waits for indexing. A streaming request can return HTTP 200 and later send an application error event.

Metrics are optional. From the repository root, with a generated database .env already present, run

```sh
chmod 600 .env
grep -q '^MEMORA_METRICS_TOKEN=' .env || printf '\nMEMORA_METRICS_TOKEN=%s\n' "$(openssl rand -hex 32)" >> .env
docker compose -f compose.yaml -f compose.monitor.yaml up -d --wait prometheus
```

Start or restart Memora using `./start.sh`. The launcher reads this token and supplies it to the Java process. If the token is set, the launcher also starts the collector. The secret is available to local administrators. Do not publish environment files or expanded Compose settings. The endpoint is disabled without a token of at least 32 characters. The bridge never proxies the metrics route.

The [local Prometheus target](http://127.0.0.1:19090/targets) should show the Memora job as up on Docker Desktop for Mac. Check the [query page](http://127.0.0.1:19090/query) after generating a few requests. Example queries

```promql
up{job="memora"}
memora_in_flight
memora_heap_bytes
sum by (route) (rate(memora_route_seconds_count[5m]))
rate(memora_stage_seconds_sum[5m]) / rate(memora_stage_seconds_count[5m])
```

Prometheus uses a private bearer token to read aggregate metrics every ten seconds. Series use fixed route and status groups or stage names. They never label an account, question, note, path, IP or trace ID. The loopback Prometheus UI is available to local users. It keeps temporary series in a capped memory filesystem with a 24-hour retention target. Container recreation clears them. To turn monitoring off, remove the local token from .env, stop the viewer and collector with `docker compose -f compose.yaml -f compose.monitor.yaml stop grafana prometheus` and restart Memora.

See the [Kubernetes lab](cluster.md) for the separate worker scaling exercise and `python3 scripts/health.py` for a local dependency check.
