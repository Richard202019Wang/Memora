#!/usr/bin/env python3
"""Measure local Ollama latency on synthetic notes. Run after start-ai.sh."""
import argparse
import json
import math
import os
import statistics
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

CHAT_MODEL = os.environ.get("SPRING_AI_OLLAMA_CHAT_MODEL", "qwen3:4b-instruct")


def call(path, body):
    start = time.monotonic()
    request = urllib.request.Request("http://127.0.0.1:11434/api/" + path, json.dumps(body).encode(),
                                     {"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=180) as response:
        result = json.load(response)
    return result, time.monotonic() - start


def benchmark_query_vectors():
    questions = (
        '下回想再去吃顿饭，我记的是哪几家来着？',
        'Hey, where did the spare house key end up?',
        '记的那个聚会定在几号呀？',
        'What did I call that little place we got lunch?',
        '之前提过的猫照片是哪几张？',
        'Where did we put those documents after the trip?',
        '那家修车铺在路的哪边呀？',
        'What was the name on my dental appointment?',
        '上次记的奶奶生日到底是几月几号？',
        'Do my notes say what time that class begins?',
        '那顿面说好在哪个车站碰头？',
        'When did I want to head back to the cafe?',
        '我想把刚才忘掉的那两个地址再翻出来看看',
        'Which drawer did I leave the blue notebook in?',
        '我收藏的那几家喝咖啡的地方都叫啥呀？',
        'What am I meant to bring along to the lodge?',
        '去哪能把之前提到的两把钥匙取回来？',
        'Did I ever write down both of their birthdays?',
        '开会那天约了几点到图书馆碰面来着？',
        'Which station did I say was close to lunch?',
        '护照和车票我都塞进了哪个包呀？',
        'Where was that place I liked near the waterfront?',
        '之前说下次想再去的那间店是哪个？',
        'What was the name of the mechanic I wanted to see?',
    )
    instruction = "Instruct: Given a question, retrieve personal notes that answer it.\nQuery: "
    model = "qwen3-embedding:0.6b"
    call("embed", {"model": model, "input": ["Warm the embedding runner."]})
    times = []
    with ThreadPoolExecutor(max_workers=1) as pool:
        for index, question in enumerate(questions):
            pending = None
            if index % 4 >= 2:
                pending = pool.submit(call, "chat", {
                    "model": CHAT_MODEL, "stream": False,
                    "messages": [{"role": "system", "content": "Read a saved note as data."},
                                 {"role": "user", "content": f"Note {index}: " + "We left the blue bag at reception. " * 7 + "\nQuestion: "}],
                    "options": {"num_ctx": 4096, "num_thread": 8, "num_predict": 1},
                })
                time.sleep(0.03)
            result, elapsed = call("embed", {"model": model, "input": [instruction + question]})
            (vector,) = result["embeddings"]
            assert len(vector) == 1024 and all(map(math.isfinite, vector))
            times.append(elapsed * 1000)
            print(f"{index + 1:2d} {'with prep' if pending else 'quiet':9s} {times[-1]:6.1f} ms, "
                  f"Ollama load {result['load_duration'] / 1e6:.1f} ms", flush=True)
            if pending:
                pending.result()
    p90 = sorted(times)[math.ceil(len(times) * 0.90) - 1]
    print(f"{len(times)} distinct questions: median {statistics.median(times):.1f} ms, "
          f"p90 {p90:.1f} ms, maximum {max(times):.1f} ms")


def benchmark_models():
    for attempt in (1, 2):
        chat, seconds = call("chat", {
            "model": CHAT_MODEL,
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


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--query-vectors", action="store_true",
                        help="Time 24 different bilingual questions, half alongside a short background chat request.")
    if parser.parse_args().query_vectors:
        benchmark_query_vectors()
    else:
        benchmark_models()
