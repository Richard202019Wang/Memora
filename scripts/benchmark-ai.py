#!/usr/bin/env python3
"""Measure local Ollama latency on synthetic notes. Run after start-ai.sh."""
import json
import time
import urllib.request


def call(path, body):
    start = time.monotonic()
    request = urllib.request.Request("http://127.0.0.1:11434/api/" + path, json.dumps(body).encode())
    with urllib.request.urlopen(request, timeout=180) as response:
        result = json.load(response)
    return result, time.monotonic() - start


for attempt in (1, 2):
    chat, seconds = call("chat", {
        "model": "qwen2.5:3b",
        "messages": [{"role": "user", "content": "My note says Miku serves sushi. What does Miku serve? Answer in Chinese."}],
        "stream": False, "options": {"temperature": 0, "num_ctx": 4096, "num_predict": 48}
    })
    rate = chat["eval_count"] * 1e9 / chat["eval_duration"]
    print(f"Chat run {attempt}: {seconds:.2f}s, {rate:.1f} tokens/s, {chat['message']['content']}", flush=True)

for attempt in (1, 2):
    batch, seconds = call("embed", {"model": "qwen3-embedding:0.6b", "input": [
        "Miku serves sushi on the waterfront.", "我收藏的日本餐厅在市中心。"
    ]})
    assert all(len(vector) == 1024 for vector in batch["embeddings"])
    print(f"Embedding run {attempt}: {seconds:.2f}s for two 1024-dimensional vectors", flush=True)
