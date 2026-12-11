"""Exercise free-form recall through the web client's API on a disposable local instance."""
import json
from pathlib import Path
import runpy
import time
import urllib.request

support = runpy.run_path(str(Path(__file__).with_name("check-assistant.py")))

def ask(owner, question, expected, language="zh", fact=None):
    req = urllib.request.Request(support["BASE"] + "assistant/stream",
        json.dumps(dict(question=question, language=language)).encode(),
        {"X-CSRF-TOKEN": owner.csrf, "Content-Type": "application/json"})
    start = time.monotonic()
    passage = None
    result = None
    for _ in range(90):
        with owner.http.open(req, timeout=180) as response:
            for line in response:
                message = json.loads(line)
                if message["event"] == "passage":
                    passage = message["data"]["id"]
                    print(f"  original {passage} at {time.monotonic() - start:.2f}s", flush=True)
                if message["event"] == "result":
                    result = message["data"]
        if result and result["status"] == "indexing":
            time.sleep(1)
            continue
        break
    assert result, question
    ids = support["ids"](result)
    print(f"{question} {time.monotonic() - start:.2f}s {result['status']} "
          f"{[(f['text'], f['source']['id']) for f in result['findings']]}", flush=True)
    assert ids == expected and (passage is None or passage in expected), (question, result, passage)
    if fact:
        assert any(fact in f["text"] for f in result["findings"]), (question, result)
    return passage

if __name__ == "__main__":
    owner = support["Client"]()
    owner.register()
    other = support["Client"]()
    other.register()
    other.note("Dinner", "We went out for sushi at a different restaurant.")
    visit = owner.note("周五晚饭", "上周五我们在 Miku Toronto 吃了炙烧寿司，店就在多伦多湖边。")
    recipe = owner.note("做饭备忘", "做寿司饭时，每两杯米加三勺醋。")
    owner.note("生日", "我的生日是2月19日。")
    repair = owner.note("修车记录", "上回车胎漏气，去的是松柏车行。")
    passport = owner.note("办事", "护照放在书桌右边的第二个抽屉。")

    # Wait for preparation without sending a question. The first ask is uncached.
    readiness = f"assistant/readiness/{visit}"
    other.request(readiness, expected=404)
    started = time.monotonic()
    while owner.request(readiness)["status"] == "preparing":
        if time.monotonic() - started > 180:
            raise AssertionError("Save-time preparation did not finish")
        time.sleep(0.5)
    print(f"Prepared in {time.monotonic() - started:.2f}s before the first question", flush=True)
    # Other recently saved notes may still be indexing.
    for _ in range(30):
        if ask(owner, "上次吃寿司是在哪儿来着", {visit}, fact="Miku") == visit:
            break
        time.sleep(2)
    else:
        raise AssertionError("No indexed passage received")
    ask(owner, "之前那顿日料我们去了哪个地方？", {visit}, fact="Miku")
    ask(owner, "Where did we go for sushi last time?", {visit}, "en", fact="Miku")
    ask(owner, "之前轮胎没气找的是哪一家？", {repair})
    ask(owner, "我那个出国要带的证件收哪儿了", {passport})
    ask(owner, "寿司饭要放多少醋？", {recipe})
    ask(owner, "我哪天打的网球？", set())
