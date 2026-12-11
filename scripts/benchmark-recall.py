"""Measure end-to-end time for five unseen questions in a disposable Mailpit instance."""
import argparse
import json
from pathlib import Path
import runpy
import time
import urllib.request

checks = runpy.run_path(str(Path(__file__).with_name("check-paraphrases.py")))


def reset_runtime(port, preload):
    if not 1 <= port <= 65535 or port == 11434:
        raise ValueError("Use a dedicated loopback Ollama port for a cold run.")
    base = f"http://127.0.0.1:{port}/api/"

    def post(endpoint, body):
        request = urllib.request.Request(base + endpoint, json.dumps(body).encode(), {"Content-Type": "application/json"})
        with urllib.request.urlopen(request, timeout=90) as response:
            response.read()

    def loaded():
        with urllib.request.urlopen(base + "ps", timeout=5) as response:
            return json.load(response)["models"]

    for model in loaded():
        post("generate", {"model": model["name"], "keep_alive": 0, "stream": False})
    deadline = time.monotonic() + 30
    while loaded():
        if time.monotonic() >= deadline:
            raise TimeoutError("The test runtime still has models loaded.")
        time.sleep(0.25)
    if preload:
        runtime_setup = runpy.run_path(str(Path(__file__).with_name("preload-ollama.py")))
        runtime_setup["preload"](port)


def first_questions():
    cases = [
        ("山岚", "Juniper", "我之前记的那家店叫什么？", "zh"),
        ("枫桥", "Aster", "What was the name of that shop I wrote down?", "en"),
        ("听雨", "Alder", "我之前存的那两家吃饭喝咖啡的地方，都叫什么名字来着？", "zh"),
    ]
    for cafe_name, restaurant_name, question, language in cases:
        owner = checks["support"]["Client"]()
        owner.register()
        cafe = owner.note("周末的片段", f"上次去的咖啡馆叫{cafe_name}，周六再去。")
        dinner = owner.note("Dinner", f"{restaurant_name} is a small restaurant by the station.")
        birthday = owner.note("生日", "我的生日是2月19日。")
        checks["wait_until_prepared"](owner, [cafe, dinner, birthday])
        names = {cafe: [cafe_name], dinner: [restaurant_name]}
        checks["ask"](owner, question, set(names), language, source_facts=names)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    runtime = parser.add_mutually_exclusive_group()
    runtime.add_argument("--cold-port", type=int, help="Unload models on the QA app's dedicated Ollama port after indexing.")
    runtime.add_argument("--preload-port", type=int, help="Clear model state, then preload the two models as during native startup.")
    parser.add_argument("--first-questions", action="store_true",
                        help="Measure each paraphrase as its own account's first question, with fresh notes.")
    args = parser.parse_args()
    if args.first_questions:
        if args.cold_port is not None:
            parser.error("--first-questions measures after indexing; use --preload-port or a running local runtime.")
        if args.preload_port is not None:
            reset_runtime(args.preload_port, preload=True)
        first_questions()
        raise SystemExit(0)
    owner = checks["support"]["Client"]()
    owner.register()
    cafe = owner.note("周末的片段", "上次去的咖啡馆叫山岚，周六再去。")
    dinner = owner.note("Dinner", "Juniper is a small restaurant by the station.")
    birthday = owner.note("生日", "我的生日是2月19日。")
    checks["wait_until_prepared"](owner, [cafe, dinner, birthday])
    if args.cold_port is not None:
        reset_runtime(args.cold_port, preload=False)
    elif args.preload_port is not None:
        reset_runtime(args.preload_port, preload=True)

    ask = checks["ask"]
    names = {cafe: ["山岚"], dinner: ["Juniper"]}
    ask(owner, "我之前记的那家店叫什么？", set(names), source_facts=names)
    ask(owner, "What was that shop called again?", set(names), "en", source_facts=names)
    ask(owner, "周六还想回哪家咖啡馆来着？", {cafe}, fact="山岚")
    ask(owner, "When do I celebrate my birthday?", {birthday}, "en")
    ask(owner, "我们有记下咖啡的价格吗？", set())
