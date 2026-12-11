"""Check a collection larger than a reader batch through both web search modes."""
import json
from pathlib import Path
import runpy
import urllib.request

checks = runpy.run_path(str(Path(__file__).with_name("check-paraphrases.py")))
support = checks["support"]


def check(owner, question, expected, scan_all, passages):
    req = urllib.request.Request(support["BASE"] + "assistant/stream",
        json.dumps(dict(question=question, language="en", scanAll=scan_all)).encode(),
        {"X-CSRF-TOKEN": owner.csrf, "Content-Type": "application/json"})
    reviewed = 0
    with owner.http.open(req, timeout=180) as response:
        result = None
        for line in response:
            event = json.loads(line)
            if event["event"] == "reviewed":
                reviewed = max(reviewed, event["data"])
            if event["event"] == "result":
                result = event["data"]
    assert result and support["ids"](result) == set(expected), (scan_all, result)
    assert len(result["findings"]) == len(expected)
    for finding in result["findings"]:
        name = expected[finding["source"]["id"]]
        assert name in finding["text"] and name in finding["source"]["quote"], finding
    if scan_all:
        assert reviewed == passages, reviewed
    print(f"PASS scanAll={scan_all}, {len(expected)} distinct sources with matching names and quotes", flush=True)


if __name__ == "__main__":
    owner = support["Client"]()
    owner.register()
    other = support["Client"]()
    other.register()
    other.note("Dinner", "My favorite sushi restaurant is Hikari.")
    names = ["Maple", "Cedar", "Willow", "Sky", "Horizon", "Elm", "Juniper", "Hazel", "Birch", "Iris", "Linden", "Orchid"]
    expected = {owner.note(f"Dinner at {name}", f"We ate sushi at {name}, a Japanese restaurant."): name for name in names}
    unrelated = [owner.note(title, body) for title, body in [
        ("Travel", "My spare key is in my backpack."), ("Birthday", "My birthday is in February."),
        ("Cycling", "I replaced the back tire."), ("Laundry", "Hang the wool sweater to dry."),
        ("Garden", "Plant the tulips in early autumn.")]]
    checks["wait_until_prepared"](owner, [*expected, *unrelated])
    for scan_all in (False, True):
        check(owner, "What were the names of the restaurants where we ate sushi?", expected, scan_all, 17)
