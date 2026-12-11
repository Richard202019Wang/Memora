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


def measure_first_question(question, language, notes):
    owner = checks["support"]["Client"]()
    owner.register()
    facts = {owner.note(title, body): variants for title, body, variants in notes}
    checks["wait_until_prepared"](owner, facts)
    expected = {note_id for note_id, variants in facts.items() if variants}
    checks["ask"](owner, question, expected, language, source_facts=facts)


def first_questions():
    cases = [
        ("山岚", "Juniper", "我之前记的那家店叫什么？", "zh"),
        ("枫桥", "Aster", "What was the name of that shop I wrote down?", "en"),
        ("听雨", "Alder", "我之前存的那两家吃饭喝咖啡的地方，都叫什么名字来着？", "zh"),
        ("青禾", "Alder House", "我翻笔记想挑个吃饭或喝咖啡的地方，当时留下了哪两个名字？", "zh"),
    ]
    for cafe_name, restaurant_name, question, language in cases:
        measure_first_question(question, language, [
            ("周末的片段", f"上次去的咖啡馆叫{cafe_name}，周六再去。", [cafe_name]),
            ("Dinner", f"{restaurant_name} is a small restaurant by the station.", [restaurant_name]),
            ("生日", "我的生日是2月19日。", []),
        ])
    measure_first_question("我出门要带的那本护照后来收哪了？", "zh", [
        ("办事", "护照放在书桌右边的第二个抽屉。", ["抽屉"]),
        ("Groceries", "The shopping bags are under the sink.", []),
    ])
    measure_first_question("Any idea where I put the spare key for safekeeping?", "en", [
        ("Baggage", "The spare key is tucked inside the blue suitcase.", ["suitcase"]),
        ("Packing list", "Bring a toothbrush and a charger.", []),
    ])
    measure_first_question("Remind me when Mom and Dad celebrate their birthdays?", "en", [
        ("妈妈的生日", "妈妈的生日是5月12日。", ["May 12", "5月12日"]),
        ("Dad’s birthday", "Dad’s birthday is October 8.", ["October 8", "10月8日"]),
        ("寄件", "快递寄出的日期是3月4日。", []),
    ])


def mixed_topics():
    # Multi-part questions require the full instruction. Adjacent events and plausible
    # distractors must not contribute a source just because they share a word.
    measure_first_question("How was I meant to wash and dry my wool jumper again?", "en", [
        ("Sweater", "Hand wash the wool sweater at 30 degrees and dry it flat.", ["30 degrees and dry it flat"]),
        ("Laundry", "The laundry room closes at nine.", []),
    ])
    measure_first_question("去捏陶那天我得自己带哪几样东西呀？", "zh", [
        ("Studio", "陶艺课要带围裙和毛巾。", ["围裙和毛巾"]),
        ("Parking", "The studio parking lot is around the corner.", []),
    ])
    measure_first_question("If my screen gives out, how long am I covered for?", "en", [
        ("Repair", "The screen warranty lasts 18 months from purchase.", ["18 months"]),
        ("Receipt", "Bought the replacement cable in April.", []),
    ])
    measure_first_question("Where do I collect the tickets and by what time?", "en", [
        ("Saturday", "Pick up the tickets at gate C before noon.", ["gate C before noon"]),
        ("Timetable", "Doors for the concert open at 6 pm.", []),
    ])
    measure_first_question("What did we call those two spots we went to for noodles and coffee?", "en", [
        ("Dinner", "The noodle shop we visited was Cedar Bowl.", ["Cedar Bowl"]),
        ("Coffee", "We got our coffee at Indigo Cup.", ["Indigo Cup"]),
        ("Groceries", "Buy a fresh bag of coffee beans.", []),
    ])
    measure_first_question("我家那个养鱼的缸能盛多少水来着？", "zh", [
        ("Home", "鱼缸能装45升水。", ["45升"]),
        ("Errands", "买鱼食花了28元。", []),
    ])
    measure_first_question("What watering schedule did I write down for each of my two plants?", "en", [
        ("Fern", "Water the fern twice a week.", ["twice a week"]),
        ("Basil", "Water the basil every morning.", ["every morning"]),
        ("Errands", "Visit the nursery next week.", []),
    ])
    measure_first_question("How much did I pay for the new kettle?", "en", [
        ("Kettle", "The new kettle has a blue handle.", []),
        ("Shopping", "We paid 35 dollars for the toaster.", []),
    ])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    runtime = parser.add_mutually_exclusive_group()
    runtime.add_argument("--cold-port", type=int, help="Unload models on the QA app's dedicated Ollama port after indexing.")
    runtime.add_argument("--preload-port", type=int, help="Clear model state, then preload the two models as during native startup.")
    workload = parser.add_mutually_exclusive_group()
    workload.add_argument("--mixed-topics", action="store_true", help="Check eight first questions across everyday topics.")
    workload.add_argument("--first-questions", action="store_true",
                        help="Measure each paraphrase as its own account's first question, with fresh notes.")
    args = parser.parse_args()
    if args.first_questions or args.mixed_topics:
        if args.cold_port is not None:
            parser.error("First-question workloads measure after indexing; use --preload-port or a running local runtime.")
        if args.preload_port is not None:
            reset_runtime(args.preload_port, preload=True)
        if args.mixed_topics:
            mixed_topics()
        else:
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
