#!/bin/sh
set -eu
cd "$(dirname "$0")"
case "${1:-}" in
    --deploy) shift; mode=deploy ;;
    ""|--mailpit) mode=start ;;
    *) echo "Use ./start.sh [--mailpit | --deploy vX.Y.Z [--from vA.B.C]]" >&2; exit 2 ;;
esac
if [ "$mode" = deploy ]; then
    if [ "$#" -ne 1 ] && { [ "$#" -ne 3 ] || [ "$2" != --from ]; }; then
        echo "Use ./start.sh --deploy vX.Y.Z [--from vA.B.C]" >&2
        exit 2
    fi
    python3 -c 'import sys; sys.path.insert(0, "scripts"); from release import version; version(sys.argv[1]); version(sys.argv[-1])' "$@"
fi
if [ "$mode" = deploy ] && [ ! -s .env ]; then
    echo "Delivery requires an existing local installation." >&2
    exit 1
fi
# Keep Spring Boot and the Ollama warmup on the same reader.
export MEMORA_GROUP_READER="${MEMORA_GROUP_READER:-true}"
if [ "$MEMORA_GROUP_READER" = false ]; then
    export SPRING_AI_OLLAMA_CHAT_MODEL="${SPRING_AI_OLLAMA_CHAT_MODEL:-qwen2.5:3b}"
fi
if [ ! -f .env ]; then
    umask 077
    secret=$(openssl rand -hex 32)
    printf 'MEMORA_DB_PASSWORD=%s\n' "$secret" > .env
fi
MEMORA_DB_PASSWORD=$(sed -n 's/^MEMORA_DB_PASSWORD=//p' .env)
export MEMORA_DB_PASSWORD
MEMORA_ONLINE_PLACES="${MEMORA_ONLINE_PLACES:-$(sed -n 's/^MEMORA_ONLINE_PLACES=//p' .env)}"
export MEMORA_ONLINE_PLACES="${MEMORA_ONLINE_PLACES:-true}"
export MEMORA_GEOAPIFY_KEY="${MEMORA_GEOAPIFY_KEY:-$(sed -n 's/^MEMORA_GEOAPIFY_KEY=//p' .env)}"
MEMORA_CACHE_PASSWORD=${MEMORA_CACHE_PASSWORD:-$(sed -n 's/^MEMORA_CACHE_PASSWORD=//p' .env)}
MEMORA_IMAGE_QUOTA_BYTES=${MEMORA_IMAGE_QUOTA_BYTES:-$(sed -n 's/^MEMORA_IMAGE_QUOTA_BYTES=//p' .env)}
export MEMORA_CACHE_PASSWORD
export MEMORA_METRICS_TOKEN="${MEMORA_METRICS_TOKEN:-$(sed -n 's/^MEMORA_METRICS_TOKEN=//p' .env)}"
export MEMORA_IMAGE_QUOTA_BYTES="${MEMORA_IMAGE_QUOTA_BYTES:-5368709120}"
: "${MEMORA_DB_PASSWORD:?Missing MEMORA_DB_PASSWORD in .env}"
if [ "${1:-}" = "--mailpit" ]; then
    if [ -f .memora.properties ] && grep -q '^spring.mail.host=' .memora.properties; then
        echo "A mail server is already configured. Use ./start.sh for real delivery." >&2
        exit 1
    fi
    export SPRING_PROFILES_ACTIVE=mailpit
    docker compose --profile mailpit up -d --wait
else
    docker compose up -d --wait
fi
if [ -n "$MEMORA_CACHE_PASSWORD" ]; then
    docker compose -f compose.yaml -f compose.cache.yaml up -d --wait cache || echo "Redis unavailable. Using local embeddings."
fi
tracing=${MEMORA_TRACING_ENABLED:-$(sed -n 's/^MEMORA_TRACING_ENABLED=//p' .env)}
export MEMORA_TRACING_ENABLED=false
# Keep the Compose file list separate from the release arguments.
start_monitoring() {
    if [ -n "$MEMORA_METRICS_TOKEN" ]; then
        if docker compose -f compose.yaml -f compose.monitor.yaml up -d --wait prometheus; then
            MEMORA_GRAFANA_ENABLED=${MEMORA_GRAFANA_ENABLED:-$(sed -n 's/^MEMORA_GRAFANA_ENABLED=//p' .env)}
            if [ "${MEMORA_GRAFANA_ENABLED:-true}" = true ]; then
                set -- -f compose.yaml -f compose.monitor.yaml
                if [ "$tracing" = true ]; then
                    if docker compose "$@" -f compose.trace.yaml up -d --no-deps tempo &&
                       python3 scripts/check-tracing.py --wait-tempo; then
                        set -- "$@" -f compose.trace.yaml
                        export MEMORA_OTLP_ENDPOINT=http://127.0.0.1:14318/v1/traces
                        export MEMORA_TRACING_ENABLED=true
                    else
                        echo "Tempo unavailable. Continuing with the metrics dashboard." >&2
                    fi
                fi
                # Pull the optional dashboard in parallel with application startup.
                (docker compose "$@" up -d --no-deps --wait grafana &&
                  echo "Grafana is ready at http://127.0.0.1:13000/d/memora-overview/memora" ||
                  echo "Grafana unavailable. Prometheus is still collecting metrics." >&2) &
            fi
        else
            echo "Prometheus unavailable. Continuing without metric collection." >&2
        fi
    fi
}
start_monitoring
if [ "$tracing" = true ] && [ "$MEMORA_TRACING_ENABLED" = false ]; then
    echo "Tracing is off. Check the local metrics token, Prometheus, Grafana settings and Tempo." >&2
fi
export TESSDATA_PREFIX="$PWD/.tessdata"
./scripts/setup-ocr.sh
./scripts/media-setup.sh --upgrade-existing || echo "Some archive previews are unavailable. Run ./scripts/media-setup.sh to retry." >&2
# Notebook access can start while local models are loading or downloading.
(./start-ai.sh || echo "Local AI startup failed. Run ./start-ai.sh to retry." >&2) &
cd memora-server
if [ "$mode" = deploy ]; then
    exec python3 ../scripts/delivery.py deploy "$@"
fi
if [ -f ../.memora-delivery/current ]; then
    exec python3 ../scripts/delivery.py resume
fi
MEMORA_TRACING_ENABLED=false mvn -B -ntp clean verify
exec java -jar target/memora-server.jar
