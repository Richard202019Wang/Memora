#!/bin/sh
# Validate optional services without starting containers or reading the user's .env.
set -eu
cd "$(dirname "$0")/.."
export MEMORA_DB_PASSWORD=ci-placeholder
export MEMORA_CACHE_PASSWORD=ci-placeholder-not-a-real-cache-password
export MEMORA_METRICS_TOKEN=ci-placeholder-not-a-real-metrics-token
compose_check() {
    docker compose --env-file /dev/null -f compose.yaml "$@" config --quiet
}
compose_check
compose_check -f compose.cache.yaml
compose_check -f compose.monitor.yaml
compose_check -f compose.monitor.yaml -f compose.trace.yaml
python3 - <<'PY'
import ast
import json
from pathlib import Path

for script in Path("scripts").glob("*.py"):
    ast.parse(script.read_text(), filename=str(script))
for filename in Path("docker/monitor").rglob("*.json"):
    board = json.loads(filename.read_text())
    assert board["uid"] and board["panels"], filename
    assert len({panel["id"] for panel in board["panels"]}) == len(board["panels"]), filename
print("Compose, diagnostics and dashboards passed.")
PY

python3 scripts/test-login-agent.py
