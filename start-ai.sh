#!/bin/sh
set -eu
# Login mode is invoked from the installation root with a pinned copy of this script.
if [ "${1:-}" != --installed ]; then cd "$(dirname "$0")"; fi
ready() { curl -fsS --max-time 2 http://127.0.0.1:11434/api/version >/dev/null 2>&1; }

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
    else
        if [ "${1:-}" = --installed ]; then
            docker compose --profile ai start ollama
        else
            docker compose --profile ai up -d --build ollama
        fi
        attempts=0
        until ready; do
            attempts=$((attempts + 1))
            [ "$attempts" -lt 40 ] || { echo "Ollama did not start." >&2; exit 1; }
            sleep 1
        done
    fi
fi
python3 - "${1:-}" <<'PY'
import json
import os
import sys
import urllib.request

base = "http://127.0.0.1:11434/api/"
with urllib.request.urlopen(base + "tags", timeout=10) as response:
    installed = {record["name"] for record in json.load(response)["models"]}
chat = os.environ.get("SPRING_AI_OLLAMA_CHAT_MODEL", "qwen3:4b-instruct")
for model in (chat, "qwen3-embedding:0.6b", "qwen3-vl:2b"):
    if model in installed:
        continue
    if sys.argv[1] == "--installed":
        print("Local model missing. Run ./start-ai.sh to install " + model, flush=True)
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
# Warm the selected reader even when reusing an existing Ollama service.
# No saved notes are sent. Keep the web startup independent of model loading.
if [ -d .memora-ollama ]; then
    nohup python3 scripts/preload-ollama.py </dev/null >.memora-ollama/preload.log 2>&1 &
else
    python3 scripts/preload-ollama.py </dev/null &
fi
