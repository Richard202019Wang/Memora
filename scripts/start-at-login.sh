#!/bin/sh
# A user LaunchAgent calls a pinned copy of this file after graphical login.
set -eu
umask 077
bundle=$(cd "$(dirname "$0")" && pwd)
cd "$1"
[ -s .env ] && [ -s "$bundle/memora-server.jar" ] && [ -d memora-server ] || {
    echo "Memora installation unavailable. Check the path and reinstall the login item." >&2
    exit 1
}
if [ -e .memora-delivery/current ]; then
    echo "This checkout uses managed releases. Use ./start.sh to resume the current release." >&2
    exit 1
fi
if nc -z -w 2 127.0.0.1 8080 >/dev/null 2>&1; then
    echo "Port 8080 is already in use. Leaving the existing service alone."
    exit 0
fi

. "$bundle/local-settings.sh"
if ! docker info >/dev/null 2>&1; then
    open -g -a Docker
    attempts=0
    until docker info >/dev/null 2>&1; do
        attempts=$((attempts + 1))
        [ "$attempts" -lt 90 ] || { echo "Docker Desktop did not become ready." >&2; exit 1; }
        sleep 2
    done
fi
# Start existing containers only. A missing volume or service needs a deliberate repair.
docker compose start postgres
attempts=0
until docker compose exec -T postgres pg_isready -q -U memora -d memora; do
    attempts=$((attempts + 1))
    [ "$attempts" -lt 60 ] || { echo "PostgreSQL did not become ready." >&2; exit 1; }
    sleep 2
done
if [ -n "$MEMORA_CACHE_PASSWORD" ]; then
    docker compose -f compose.yaml -f compose.cache.yaml start cache || echo "Cache unavailable."
fi
export MEMORA_TRACING_ENABLED=false
if [ -n "$MEMORA_METRICS_TOKEN" ]; then
    set -- -f compose.yaml -f compose.monitor.yaml
    docker compose "$@" start prometheus || echo "Metrics unavailable."
    if [ "$(sed -n 's/^MEMORA_GRAFANA_ENABLED=//p' .env)" != false ]; then
        if [ "$(sed -n 's/^MEMORA_TRACING_ENABLED=//p' .env)" = true ] &&
           docker compose "$@" -f compose.trace.yaml start tempo &&
           python3 "$bundle/check-tracing.py" --wait-tempo; then
            set -- "$@" -f compose.trace.yaml
            export MEMORA_TRACING_ENABLED=true MEMORA_OTLP_ENDPOINT=http://127.0.0.1:14318/v1/traces
        fi
        docker compose "$@" start grafana || echo "Dashboard unavailable."
    fi
fi
export TESSDATA_PREFIX="$PWD/.tessdata"
(sh "$bundle/start-ai.sh" --installed || echo "Start local AI with ./start-ai.sh to repair missing models.") &
cd memora-server
exec java -jar "$bundle/memora-server.jar" --server.address=127.0.0.1 --server.port=8080
