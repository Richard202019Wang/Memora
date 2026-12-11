#!/usr/bin/env python3
"""Exercise the real models against a disposable Memora instance with Mailpit."""
import http.cookiejar
import json
import os
import re
import secrets
import time
import urllib.error
import urllib.parse
import urllib.request

BASE = os.environ.get("MEMORA_TEST_URL", "http://127.0.0.1:18080").rstrip("/") + "/api/v1/"
INBOX = "http://127.0.0.1:18025/api/v1/"
if urllib.parse.urlsplit(BASE).hostname not in ("localhost", "127.0.0.1"):
    raise SystemExit("Use a loopback test instance.")


class Client:
    def __init__(self):
        self.http = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.csrf = ""
        assert self.session()["mailMode"] == "preview", "Use a disposable database and the Mailpit profile."

    def request(self, path, method="GET", data=None, expected=200):
        body = None
        headers = {"X-CSRF-TOKEN": self.csrf}
        if data is not None:
            if path == "login":
                headers["Content-Type"] = "application/x-www-form-urlencoded"
                body = urllib.parse.urlencode(data).encode()
            else:
                headers["Content-Type"] = "application/json"
                body = json.dumps(data).encode()
        try:
            response = self.http.open(urllib.request.Request(BASE + path, body, headers, method=method), timeout=180)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            raw = response.read()
            assert response.status == expected, (path, response.status, expected, raw[:300])
        return json.loads(raw) if raw else None

    def session(self):
        session = self.request("session")
        self.csrf = session["csrfToken"]
        return session

    def register(self):
        username = "qa-" + secrets.token_hex(6)
        email = username + "@example.test"
        password = secrets.token_hex(16)
        self.request("registration-codes", "POST", {"email": email}, 202)
        with urllib.request.urlopen(INBOX + "messages") as response:
            messages = json.load(response)["messages"]
        message = next(m for m in messages if m["To"][0]["Address"] == email)
        with urllib.request.urlopen(INBOX + "message/" + message["ID"]) as response:
            code = re.search(r"\b\d{6}\b", json.load(response)["Text"]).group()
        self.request("accounts", "POST", dict(username=username, email=email, password=password, code=code), 201)
        self.request("login", "POST", dict(username=username, password=password), 204)
        assert self.session()["username"] == username

    def note(self, title, content):
        return self.request("memories", "POST", dict(title=title, content=content), 201)["id"]

    def ask(self, question, language):
        start = time.monotonic()
        for _ in range(120):
            reply = self.request("assistant", "POST", dict(question=question, language=language))
            if reply["status"] != "indexing":
                print(f'{language} {reply["status"]} in {time.monotonic()-start:.1f}s', flush=True)
                for item in reply["findings"]:
                    source = item["source"]
                    note = self.request("memories/" + str(source["id"]))
                    assert any(source["quote"] in note[key] for key in ("title", "content", "recognizedText", "photoDescription"))
                    print("  ", item["text"], "|", source["title"], flush=True)
                return reply
            time.sleep(1)
        raise AssertionError("Indexing did not finish")


def ids(reply):
    return {f["source"]["id"] for f in reply["findings"]}


if __name__ == "__main__":
    owner, other = Client(), Client()
    owner.request("assistant", "POST", {"question": "Private notes?", "language": "en"}, 401)
    owner.register()
    other.register()
    secret = other.note("Private sushi restaurant", "Sakura is my secret Japanese restaurant.")
    assert ids(other.ask("Which Japanese restaurant is in my notes?", "en")) == {secret}
    assert owner.ask("Which restaurants did I save?", "en")["status"] == "insufficient"
    owner.request("memories/" + str(secret), expected=404)
    miku = owner.note("Miku Toronto", "Miku Toronto is a Japanese sushi restaurant on the waterfront.")
    first = owner.ask("Which Japanese restaurants did I save?", "en")
    assert ids(first) == {miku}, first
    kinka = owner.note("Kinka Izakaya", "我收藏的另一家日本餐厅叫 Kinka Izakaya，在市中心。")
    zh = owner.ask("我之前收藏了哪些日本餐厅？", "zh")
    assert ids(zh) == {miku, kinka}, zh
    location = owner.ask("Kinka Izakaya 在哪里？请用中文回答。", "zh")
    assert kinka in ids(location) and any("市中心" in f["text"] for f in location["findings"]), location
    en = owner.ask("Which Japanese restaurants did I save?", "en")
    assert ids(en) == {miku, kinka}, en
    assert owner.ask("What phone number did I save for Miku Toronto?", "en")["status"] == "insufficient"
    assert owner.ask("What is my dentist appointment confirmation number?", "en")["status"] == "insufficient"
    owner.request("memories/" + str(miku), "PUT", dict(title="Hardware shop", content="Bought paint at a hardware shop."))
    assert ids(owner.ask("Which Japanese restaurants did I save?", "en")) == {kinka}
    owner.request("memories/" + str(kinka), "DELETE", expected=204)
    assert owner.ask("Which Japanese restaurants did I save?", "en")["status"] == "insufficient"
    cafe = owner.note("Weekend plans", "上次去的咖啡馆叫山岚，周六再去。")
    other_shop = owner.note("Dinner", "Juniper is a small restaurant by the station.")
    owner.note("Birthday", "My birthday is in February.")
    owner.request("memories/" + str(miku), "DELETE", expected=204)
    names = owner.ask("我之前记的那家店叫什么？", "zh")
    assert ids(names) == {cafe, other_shop} and names["status"] == "multipleNames", names
    assert {f["text"] for f in names["findings"]} == {"山岚", "Juniper"}, names
    assert ids(owner.ask("What was that shop called again?", "en")) == {cafe, other_shop}
    assert owner.ask("那家叫什么来着？", "zh")["status"] == "needSubject"
    for number in range(7):
        other.note(f"Journal {number}", "A short journal entry.")
    batch = other.request("assistant", "POST", dict(question="Which journals?", language="en"))
    assert batch["status"] in ("indexing", "answered"), batch
    print("PASS bounded indexing batches")
    print("PASS bilingual retrieval, exact citations, backfill, edits, deletions, privacy and missing evidence.")
