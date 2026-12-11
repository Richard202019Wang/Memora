"""Exercise free-form recall through the web client's API on a disposable local instance."""
import json
from pathlib import Path
import runpy
import time
import urllib.request

support = runpy.run_path(str(Path(__file__).with_name("check-assistant.py")))

def ask(owner, question, expected, language="zh", fact=None, source_facts=None):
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
    if source_facts:
        assert len(result["findings"]) == len(ids), (question, "duplicate source")
        for finding in result["findings"]:
            source = finding["source"]
            variants = source_facts[source["id"]]
            assert any(value in finding["text"] for value in variants), (question, finding)
            note = owner.request(f"memories/{source['id']}")
            assert source["quote"] and any(source["quote"] in (note.get(field) or "")
                for field in ("title", "content", "recognizedText", "photoDescription")), (question, source)
    return passage


def wait_until_prepared(owner, note_ids):
    started = time.monotonic()
    while any(owner.request(f"assistant/readiness/{note_id}")["status"] != "ready" for note_id in note_ids):
        if time.monotonic() - started > 180:
            raise AssertionError("Save-time preparation did not finish")
        time.sleep(0.5)
    print(f"Prepared in {time.monotonic() - started:.2f}s before the first question", flush=True)


if __name__ == "__main__":
    owner = support["Client"]()
    owner.register()
    other = support["Client"]()
    other.register()
    other.note("Dinner", "We went out for sushi at a different restaurant.")
    visit = owner.note("周五晚饭", "上周五我们在 Miku Toronto 吃了炙烧寿司，店就在多伦多湖边。")
    recipe = owner.note("做饭备忘", "做寿司饭时，每两杯米加三勺醋。")
    birthday = owner.note("生日", "我的生日是2月19日。")
    repair = owner.note("修车记录", "上回车胎漏气，去的是松柏车行。")
    passport = owner.note("办事", "护照放在书桌右边的第二个抽屉。")

    # Wait for preparation without sending a question. The first ask is uncached.
    other.request(f"assistant/readiness/{visit}", expected=404)
    wait_until_prepared(owner, [visit, recipe, birthday, repair, passport])
    assert ask(owner, "上次吃寿司是在哪儿来着", {visit}, fact="Miku") == visit
    ask(owner, "之前那顿日料我们去了哪个地方？", {visit}, fact="Miku")
    ask(owner, "Where did we go for sushi last time?", {visit}, "en", fact="Miku")
    ask(owner, "之前轮胎没气找的是哪一家？", {repair})
    ask(owner, "我那个出国要带的证件收哪儿了", {passport})
    ask(owner, "寿司饭要放多少醋？", {recipe})
    ask(owner, "我哪天打的网球？", set())

    places = support["Client"]()
    places.register()
    cafe = places.note("周末的片段", "上次去的咖啡馆叫山岚，周六再去。")
    dinner = places.note("Dinner", "Juniper is a small restaurant by the station.")
    unrelated = places.note("Birthday", "My birthday is in February.")
    wait_until_prepared(places, [cafe, dinner, unrelated])
    ask(places, "想再去我记过的那两家吃东西的地方，它们叫什么名字？", {cafe, dinner},
        source_facts={cafe: ["山岚"], dinner: ["Juniper"]})
    noodles = places.note("Brunch", "第三家是面馆松竹，在公园旁边。")
    wait_until_prepared(places, [cafe, dinner, noodles, unrelated])
    names = {cafe: ["山岚"], dinner: ["Juniper"], noodles: ["松竹"]}
    ask(places, "之前记过哪些店，名字都是什么来着？", set(names), source_facts=names)
    ask(places, "I saved some places to eat or get coffee. What were their names?", set(names), "en", source_facts=names)

    dates = support["Client"]()
    dates.register()
    mine = dates.note("我的生日", "我的生日是2月19日。")
    other_birthday = dates.note("小焦躁生日", "生日是12月31日。")
    postage = dates.note("寄件", "寄件日期是3月4日。")
    wait_until_prepared(dates, [mine, other_birthday, postage])
    birthdays = {mine: ["2月19日", "February 19"], other_birthday: ["12月31日", "December 31"]}
    ask(dates, "When were those birthdays I wrote down?", set(birthdays), "en", source_facts=birthdays)

    travel = support["Client"]()
    travel.register()
    lodge = travel.note("Check-in at Cedar Lodge", "At Cedar Lodge I left the spare key at the reception drawer. "
                        "The entrance faces the garden. The clerk wrote the check-in details on paper.")
    wait_until_prepared(travel, [lodge])
    ask(travel, "When I checked in at Cedar Lodge, where did the spare key end up?", {lodge}, "en", fact="reception drawer")
