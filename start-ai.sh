#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ -n "$(docker compose ps -q ollama 2>/dev/null)" ] || ! curl -fsS --max-time 3 http://127.0.0.1:11434/api/version >/dev/null 2>&1; then
    docker compose --profile ai up -d --build ollama
    attempts=0
    until curl -fsS --max-time 2 http://127.0.0.1:11434/api/version >/dev/null 2>&1; do
        attempts=$((attempts + 1))
        [ "$attempts" -lt 40 ] || { echo "Ollama did not start." >&2; exit 1; }
        sleep 1
    done
fi
python3 - <<'PY'
import json
import urllib.request

base = "http://127.0.0.1:11434/api/"
with urllib.request.urlopen(base + "tags", timeout=10) as response:
    installed = {record["name"] for record in json.load(response)["models"]}
for model in ("qwen2.5:3b", "qwen3-embedding:0.6b", "qwen3-vl:2b"):
    if model in installed:
        continue
    print("Downloading " + model, flush=True)
    request = urllib.request.Request(base + "pull", json.dumps({"model": model}).encode())
    with urllib.request.urlopen(request, timeout=600) as response:
        for line in response:
            progress = json.loads(line)
            if "error" in progress:
                raise RuntimeError(progress["error"])
        if progress.get("status") != "success":
            raise RuntimeError("Incomplete download for " + model)
print("Local models are ready.")
PY
