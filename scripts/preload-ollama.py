"""Prepare fixed recall instructions on a local Ollama runtime before the first user question."""
import argparse
import json
import os
from pathlib import Path
import urllib.request

PROMPTS = Path(__file__).resolve().parents[1] / "memora-server/src/main/resources/recall"


def preload(port):
    def post(endpoint, body):
        request = urllib.request.Request(f"http://127.0.0.1:{port}/api/{endpoint}",
                                         json.dumps(body).encode(), {"Content-Type": "application/json"})
        with urllib.request.urlopen(request, timeout=90) as response:
            content = json.load(response)
            if content.get("error"):
                raise RuntimeError(content["error"])

    for name, user_prefix in (("text-passage", "Text only\n1."), ("copied-span", "Note: "), ("candidates", "Question: ")):
        instructions = (PROMPTS / (name + ".txt")).read_text(encoding="utf-8").strip()
        post("chat", {"model": os.environ.get("SPRING_AI_OLLAMA_CHAT_MODEL", "qwen3:4b-instruct"), "stream": False,
                      "messages": [{"role": "system", "content": instructions}, {"role": "user", "content": user_prefix}],
                      "options": {"temperature": 0, "num_ctx": 4096, "num_thread": 8, "num_predict": 1}})

    # The chat model can evict the previous embedding runner when switching readers.
    post("embed", {"model": "qwen3-embedding:0.6b", "input": "Prepare the local index to retrieve personal notes."})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", default=11434, type=int)
    preload(parser.parse_args().port)
