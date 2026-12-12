"""Score unseen conversational questions on isolated accounts via the normal streaming API."""
import argparse
import json
import math
import re
from pathlib import Path
import runpy
import statistics
import time
import urllib.request

checks = runpy.run_path(str(Path(__file__).with_name("check-paraphrases.py")))
support = checks["support"]

# The expected facts are tied to a source. Each tuple of alternatives counts as one fact.
SUITES = [
    ({
        "balcony": "阳台的薄荷每周三浇水，每次浇250毫升。",
        "office": "办公室的绿萝每周五浇水，每次浇400毫升。",
        "supplies": "上个月买了一个能装800毫升的浇水壶。",
        "rehearsal": "排练室的门禁码是6814，进门后往左走。",
        "delivery": "快递柜取件码是6819。",
        "repair": "那家修小提琴的店叫弦月，在榆树街。",
        "class": "上回学拉小提琴的教室在槐树街。",
        "cabin": "When we stayed at the cabin we borrowed a canoe from Otter Dock.",
    }, [
        ("zh", "这周得给哪几盆植物补水，分别哪天、浇多少呀？",
         {"balcony": ["薄荷", "周三", "250", "毫升"], "office": ["绿萝", "周五", "400", "毫升"]}),
        ("zh", "要进咱们练琴的屋子，键盘上得按哪串数字来着？", {"rehearsal": ["6814"]}),
        ("zh", "我之前记的那家修小提琴的店叫什么？", {"repair": ["弦月"]}),
        ("zh", "琴又坏了，上回送修那地方的招牌写的啥呀？", {"repair": ["弦月"]}),
        ("zh", "我在小木屋度假时找谁借的船啊？", {"cabin": ["Otter Dock"]}),
        ("zh", "楼下拿包裹要输的那几个数是多少呀？", {"delivery": ["6819"]}),
        ("zh", "那次修琴到底掏了多少钱啊？", {}),
        ("zh", "想翻翻我拍的那张小提琴照片，有吗？", {}),
    ]),
    ({
        "north": "The north kiln fires at 980 degrees for 6 hours.",
        "south": "The south kiln fires at 1120 degrees for 8 hours.",
        "studio": "The pottery studio opens at 8 am.",
        "brown": "We named our brown foster rabbit Pippin.",
        "grey": "Our grey foster rabbit is called Mallow.",
        "errand": "Buy hay for the foster rabbits on Thursday.",
        "ride": "The shuttle to the observatory leaves from Bay C at 7 pm.",
        "return": "The last shuttle back from the observatory departs at 11 pm.",
        "club": "我们参加的观鸟小组叫蓝羽。",
    }, [
        ("en", "Remind me how hot and for how long we run each of those kilns?",
         {"north": ["980", "6 hours"], "south": ["1120", "8 hours"]}),
        ("en", "What was that brown foster rabbit called again?", {"brown": ["Pippin"]}),
        ("en", "I'm drawing a blank on both bunnies' names. Help?", {"brown": ["Pippin"], "grey": ["Mallow"]}),
        ("en", "If I'm heading up to see the stars, where do I catch the ride and at what time?",
         {"ride": ["Bay C", ("7 pm", "7pm", "19:00")]}),
        ("en", "How late can I leave the observatory and still get a lift back?", {"return": [("11 pm", "11pm", "23:00")]}),
        ("en", "What did that birdwatching group we joined go by?", {"club": [("蓝羽", "Blue Feather")]}),
        ("en", "Did I jot down the vet's phone number for the rabbits?", {}),
        ("en", "How much did the ride up to the observatory cost me?", {}),
    ]),
]


# Run this set separately after development. It uses distinct notes and subjects.
HOLDOUT = [
    ({
        "珐琅": "做珐琅胸针要带铜片和防护眼镜。",
        "木工": "木工课要带砂纸和铅笔。",
        "唱片": "城西淘二手黑胶的那家店叫回声阁。",
        "海报": "给卧室买海报的店叫纸月亮。",
        "滤芯": "厨房净水器的滤芯每隔90天换一次。",
        "风扇": "风扇的滤网每隔30天洗一次。",
        "tickets": "I booked seats D14 and D15 for the puppet show.",
    }, [
        ("zh", "明儿去做胸针，出门前得往包里装哪两样？", {"珐琅": ["铜片", "眼镜"]}),
        ("zh", "我前阵子逛的旧唱片铺子，店名你还记得吗？", {"唱片": ["回声阁"]}),
        ("zh", "我记过的买黑胶和买海报的地方分别叫啥呀？", {"唱片": ["回声阁"], "海报": ["纸月亮"]}),
        ("zh", "家里喝水那个过滤装置，多久得换一次里面的芯？", {"滤芯": ["90", "天"]}),
        ("zh", "去看木偶戏咱俩坐哪两个位子来着？", {"tickets": ["D14", "D15"]}),
        ("zh", "之前买那张海报花了几块钱来着？", {}),
    ]),
    ({
        "Ferry": "We boarded the island ferry at Pier 12 at noon.",
        "Rentals": "We picked up the bikes at Harbor Wheel on the island.",
        "Deposit": "The bike rental deposit was 45 dollars per person.",
        "Tea": "Steep the white tea at 75 degrees for 3 minutes.",
        "Herbal": "Steep the mint tea at 95 degrees for 5 minutes.",
        "Locker": "My climbing shoes are in locker B17 on the lower level.",
        "Books": "我们周末的读书会叫星河。",
    }, [
        ("en", "Where did we get on the boat to the island, and when was that?", {"Ferry": ["Pier 12", ("noon", "12 pm")]}),
        ("en", "Who sorted us out with wheels when we got to the island?", {"Rentals": ["Harbor Wheel"]}),
        ("en", "How much did each of us put down as security for those bikes?", {"Deposit": ["45", ("dollars", "$")]}),
        ("en", "Talk me through the temperatures and brew times for both teas again?",
         {"Tea": ["75", "3 minutes"], "Herbal": ["95", "5 minutes"]}),
        ("en", "I can't find my rock climbing footwear. Which level and locker should I check?", {"Locker": ["lower", "B17"]}),
        ("en", "Was there a booking reference for the ferry in my notes?", {}),
    ]),
    ({
        "展览": "版画展周六下午两点在市民中心开幕。",
        "画册": "昨晚买的版画图录花了68元。",
        "陶笛": "陶笛课每周二晚上在社区中心上课。",
        "Tailor": "My coat alterations cost $37 at Linden Tailors.",
        "Watch": "I can collect my repaired watch on Monday after 4 pm.",
        "Bakery": "The bakery on the corner is called Rye House.",
    }, [
        ("zh", "周六版画展几点开始，地方在哪来着？", {"展览": ["两点", "市民中心"]}),
        ("zh", "去看版画展要掏多少门票钱啊？", {}),
        ("zh", "上陶笛课那位老师姓啥？", {}),
        ("zh", "我买版画图录那家书店在哪条街？", {}),
        ("en", "Who took in my coat, and what did they charge?", {"Tailor": ["Linden", "37"]}),
        ("en", "When can I pick up the coat I had altered?", {}),
        ("en", "How much was I charged for fixing my watch?", {}),
        ("en", "What's the street number of that bakery on the corner?", {}),
    ]),
]


def ask(owner, question, language):
    request = urllib.request.Request(support["BASE"] + "assistant/stream",
        json.dumps(dict(question=question, language=language)).encode(),
        {"X-CSRF-TOKEN": owner.csrf, "Content-Type": "application/json"})
    with owner.http.open(request, timeout=180) as response:
        for line in response:
            event = json.loads(line)
            if event["event"] == "result":
                return event["data"]
    raise RuntimeError("Missing final answer")


def matches(text, fact):
    choices = (fact,) if isinstance(fact, str) else fact
    for value in choices:
        pattern = re.escape(value)
        if value[0].isdigit():
            pattern = r"(?<!\d)" + pattern
        if value[-1].isdigit():
            pattern += r"(?!\d)"
        if re.search(pattern, text, re.IGNORECASE):
            return True
    return False


def evaluate(suites):
    times = []
    correct = matched = returned = expected = exact = 0
    unsupported = abstained = 0
    multi = complete_multi = missing_only = extra_only = both = other = 0
    required_multi = matched_multi = 0
    for notes, cases in suites:
        owner = support["Client"]()
        owner.register()
        titles = {owner.note(title, body): title for title, body in notes.items()}
        checks["wait_until_prepared"](owner, list(titles))
        for language, question, facts in cases:
            start = time.monotonic()
            result = ask(owner, question, language)
            times.append(time.monotonic() - start)
            assert result["status"] != "indexing", result
            answers = {}
            for item in result["findings"]:
                source = item["source"]
                title = titles[source["id"]]
                assert title not in answers and source["title"] == title
                assert source["quote"] and (source["quote"] in notes[title] or source["quote"] == title)
                answers[title] = item["text"]
            returned += len(answers)
            expected += len(facts)
            matched += len(facts.keys() & answers.keys())
            exact += answers.keys() == facts.keys()
            passed = answers.keys() == facts.keys() and all(
                matches(answers[key], fact) for key in facts for fact in facts[key])
            if not facts:
                unsupported += 1
                passed = passed and result["status"] == "insufficient"
                abstained += passed
            if len(facts) > 1:
                multi += 1
                complete_multi += passed
                required_multi += len(facts)
                matched_multi += len(facts.keys() & answers.keys())
                if not passed:
                    missing = facts.keys() - answers.keys()
                    extra = answers.keys() - facts.keys()
                    if missing and extra:
                        both += 1
                    elif missing:
                        missing_only += 1
                    elif extra:
                        extra_only += 1
                    else:
                        other += 1
            correct += passed
            print(json.dumps(dict(question=question, expected=list(facts), answers=answers, passed=passed,
                                  seconds=round(times[-1], 3)), ensure_ascii=False), flush=True)
    print(f"Complete facts and sources {correct}/{len(times)}, exact source sets {exact}/{len(times)}, "
          f"source precision {matched}/{returned}, recall {matched}/{expected}, "
          f"correct abstentions {abstained}/{unsupported}, "
          f"median {statistics.median(times):.2f}s, P95 {sorted(times)[math.ceil(len(times) * 0.95) - 1]:.2f}s, "
          f"max {max(times):.2f}s")

    if multi:
        print(f"Complete multi-source answers {complete_multi}/{multi}, "
              f"required multi-source citations returned {matched_multi}/{required_multi}, "
              f"incomplete questions with missing sources only {missing_only}, extra sources only {extra_only}, "
              f"both {both}, other {other}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--holdout", action="store_true", help="Use the separate evaluation set")
    evaluate(HOLDOUT if parser.parse_args().holdout else SUITES)
