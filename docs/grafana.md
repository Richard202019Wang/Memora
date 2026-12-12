# Phase 14 · Local Grafana

[Open the Memora dashboard](http://127.0.0.1:13000/d/memora-overview/memora) on the Mac. It uses the existing Prometheus collector. No Grafana Cloud account, API key, login or plugin installation is required. The dashboard and queries are in [overview.json](../docker/monitor/grafana/boards/overview.json).

The optional [Phase 19 Tempo overlay](tracing.md) adds per-request traces. If you use it, include `-f compose.trace.yaml` after `-f compose.monitor.yaml` in the startup commands below to keep the trace viewer provisioned.

## Start and stop

Enable the private metrics token once using the [monitoring guide](monitoring.md). After that, `./start.sh` starts Prometheus and launches Grafana alongside the app. The first launch downloads a pinned Grafana image. A failed download leaves the notebook and Prometheus available. If Prometheus is already running, start just Grafana from the repository root.

```sh
docker compose -f compose.yaml -f compose.monitor.yaml up -d --no-deps --wait grafana
python3 scripts/check-grafana.py
```

The read-only check requires a running Memora app and at least one successful scrape. It checks dashboard provisioning, permissions and every panel query via Grafana. It never submits an assistant question. If the API status is offline, check the [Prometheus targets](http://127.0.0.1:19090/targets). Use the numeric loopback address in the dashboard link.

To stop the viewer and keep the collector running, use

```sh
docker compose -f compose.yaml -f compose.monitor.yaml stop grafana
```

To skip the viewer on subsequent launches, set `MEMORA_GRAFANA_ENABLED=false` in the local `.env`. To stop both services, append `prometheus` to the stop command and follow the monitoring guide to disable collection.

## Read the charts

- **Memora API** checks the Prometheus scrape. A green result does not prove that Ollama can answer questions.
- **Active requests** is a point-in-time count sampled every ten seconds. **Calls / min** describes the last five minutes. The heap charts cover Java heap use only. The Grafana container has a separate 384 MiB memory limit.
- **API response time by route** shows the mean server duration in each five-minute window. Two scrapes and an increase in a counter are required. Request periods without measurements can be blank. Streaming errors after the first HTTP response headers can still count as 2xx.
- **Assistant stages** shows the average elapsed time of each executed stage since the last Spring Boot start. Ask a question in Memora to populate the graph. Wait for the next scrape and refresh, usually within 25 seconds. RETRIEVAL includes embedding, RANKING orders candidates and READING reads evidence. A cached answer may skip stages. FULL_SCAN covers the combined full scan. Averages have different sample counts. For a single slow response, follow its [request trace](monitoring.md).
- **HTTP responses / min** groups by status class. Check 4xx for denied or invalid requests and 5xx for server errors. Counts include other API users on this Mac.

## Privacy and lifetime

Grafana binds only to `127.0.0.1:13000` and grants anonymous Viewer access to local users. Local users can query **all series** from its data source. Keep this collector dedicated to Memora and do not expose the dashboard or Prometheus through a tunnel or the phone bridge. The initial admin account, self-registration, analytics and automatic plugin installs are disabled. The Grafana process receives no Memora passwords or metrics token. The dashboards and data source configuration are mounted read-only. Edit the JSON in the repository to make lasting changes.

With [tracing](tracing.md) enabled, local viewers can also query the shared Tempo data source. Grafana uses temporary local storage and reads time series from Prometheus through the Compose network. Restarting Grafana reprovisions the dashboard. Prometheus keeps at most a day of temporary history, subject to its storage limit. Restarting the collector clears its in-memory storage.
