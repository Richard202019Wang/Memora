"""Prepare fixed recall instructions on a local Ollama runtime before the first user question."""
import argparse
import json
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

    post("embed", {"model": "qwen3-embedding:0.6b", "input": "Prepare the local index to retrieve personal notes."})
    for name, user_prefix in (("text-passage", "Text only\n1."), ("copied-span", "Note: "), ("candidates", "Question: ")):
        instructions = (PROMPTS / (name + ".txt")).read_text(encoding="utf-8").strip()
        post("chat", {"model": "qwen2.5:3b", "stream": False,
                      "messages": [{"role": "system", "content": instructions}, {"role": "user", "content": user_prefix}],
                      "options": {"temperature": 0, "num_ctx": 4096, "num_thread": 8, "num_predict": 1}})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", default=11434, type=int)
    preload(parser.parse_args().port)
