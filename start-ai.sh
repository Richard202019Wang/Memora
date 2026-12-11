#!/bin/sh
set -eu
cd "$(dirname "$0")"
ready() { curl -fsS --max-time 2 http://127.0.0.1:11434/api/version >/dev/null 2>&1; }

native_started=0
if ! ready; then
    if [ "$(uname -s)" = Darwin ] && [ "$(uname -m)" = arm64 ] && [ -x .memora-ollama/ollama ]; then
        # The native runner may see Metal in Terminal but only CPU in a restricted session.
        devices=$(.memora-ollama/llama-server-original --list-devices 2>/dev/null) || devices=''
        MEMORA_NATIVE_CPU=1
        if printf '%s\n' "$devices" | grep -Eq '^[[:space:]]*[^:[:space:]][^:]*: .+\([1-9][0-9]* MiB,'; then
            MEMORA_NATIVE_CPU=0
        fi
        export MEMORA_NATIVE_CPU
        OLLAMA_HOST=127.0.0.1:11434 OLLAMA_NO_CLOUD=1 OLLAMA_NOPRUNE=1 OLLAMA_NUM_PARALLEL=1 \
        OLLAMA_CONTEXT_LENGTH=4096 OLLAMA_MAX_LOADED_MODELS=2 OLLAMA_KEEP_ALIVE="${MEMORA_MODEL_KEEP_ALIVE:-2h}" \
        OLLAMA_MODELS="${MEMORA_MODEL_DIR:-${OLLAMA_MODELS:-$HOME/.ollama/models}}" \
            nohup .memora-ollama/ollama serve </dev/null >.memora-ollama/server.log 2>&1 &
        native_pid=$!
        attempts=0
        until ready; do
            if ! kill -0 "$native_pid" 2>/dev/null || [ "$attempts" -ge 30 ]; then
                echo "Native Ollama did not start. See .memora-ollama/server.log." >&2
                exit 1
            fi
            attempts=$((attempts + 1))
            sleep 1
        done
        native_started=1
    else
        docker compose --profile ai up -d --build ollama
        attempts=0
        until ready; do
            attempts=$((attempts + 1))
            [ "$attempts" -lt 40 ] || { echo "Ollama did not start." >&2; exit 1; }
            sleep 1
        done
    fi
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
# Start loading the two text models while Spring Boot starts. These local
# requests contain no notes or questions and run only on a fresh managed daemon.
if [ "$native_started" = 1 ]; then
    preload() {
        curl -fsS --max-time 90 -H 'Content-Type: application/json' --data "$2" \
            "http://127.0.0.1:11434/api/$1" -o /dev/null
    }
    (
        preload embed '{"model":"qwen3-embedding:0.6b","input":"."}'
        preload chat '{"model":"qwen2.5:3b","messages":[],"stream":false,"options":{"num_ctx":4096,"num_thread":8}}'
    ) </dev/null >.memora-ollama/preload.log 2>&1 &
fi
