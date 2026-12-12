"""Independent Phase 3 bilingual validation notebooks, fixed before evaluation."""
NEW = [
    ({
        "迎宾": "婚礼当天小芮负责在门口给宾客签到。",
        "仪式": "婚礼上负责把戒指送上台的是阿辰。",
        "晚宴": "婚宴上第一个上台致辞的是舅舅。",
        "席位甲": "婚宴给我爸妈安排的是三号桌。",
        "席位乙": "大学同学们在婚宴上坐八号桌。",
        "花艺": "婚礼的手捧花用的是白色洋桔梗。",
        "布置": "婚宴每张桌上都摆了粉色芍药。"
    }, [
        ("zh", "结婚那天，签到、送戒指上台、头一个致辞的分别是谁呀？", {"迎宾": ["小芮", "签到"], "仪式": ["阿辰", "戒指"], "晚宴": ["舅舅", "致辞"]}),
        ("zh", "我那束捧花当时选的是哪种花来着？", {"花艺": ["洋桔梗"]}),
        ("zh", "我爸妈和大学那帮同学，吃喜酒时各坐几号桌？", {"席位甲": ["爸妈", "三号桌"], "席位乙": ["大学同学", "八号桌"]}),
        ("zh", "婚宴那天每桌坐了几个人？", {}),
        ("zh", "婚礼上手里捧的花和桌上摆的花各是什么颜色的？", {"花艺": ["手捧花", "白色"], "布置": ["桌", "粉色"]}),
        ("zh", "婚礼那天客人在哪儿签到啊？", {"迎宾": ["门口"]})
    ]),
    ({
        "First frame": "I scored 138 in the first of three games of bowling on Friday.",
        "Second game": "I finished Friday's second bowling game with 162 points.",
        "Closer": "My score in Friday's third bowling game was 149.",
        "Partner": "Tess bowled a 175 in the second game on Friday.",
        "Old record": "My own all-time bowling high is 204.",
        "Bench": "I replaced the finger inserts on my blue 12-pound bowling ball last month.",
        "Rack": "Tess used the orange 10-pound ball for every game on Friday."
    }, [
        ("en", "How many strikes did I get in the third game on Friday?", {}),
        ("en", "Can you pull up my three bowling scores from Friday in order?", {"First frame": ["138", "first"], "Second game": ["162", "second"], "Closer": ["149", "third"]}),
        ("en", "What was the highest score I've ever bowled?", {"Old record": ["204"]}),
        ("en", "How did Tess and I each do in game two on Friday?", {"Partner": ["Tess", "175"], "Second game": ["162"]}),
        ("en", "How heavy are the blue and orange bowling balls again?", {"Bench": ["blue", "12-pound"], "Rack": ["orange", "10-pound"]}),
        ("en", "What was Tess's score in the first game that night?", {})
    ]),
    ({
        "音频": "我的听书会员每个月扣18元。",
        "视频": "我每个月付25元续费电影会员。",
        "同步": "我的云盘会员按月收费12元。",
        "家庭": "妈妈的听书会员每个月扣15元。",
        "提醒甲": "我的听书会员每月六号自动续费。",
        "提醒乙": "我的电影会员每月二十号自动续费。",
        "空间": "我的云盘会员包含两千GB的存储空间。"
    }, [
        ("zh", "我妈的听书会员是每个月几号扣钱啊？", {}),
        ("zh", "我跟我妈听书，每人一个月花多少钱？", {"音频": ["18元"], "家庭": ["妈妈", "15元"]}),
        ("zh", "我自己听书、看电影、存文件这三项会员费每月各交多少？", {"音频": ["听书", "18元"], "视频": ["电影", "25元"], "同步": ["云盘", "12元"]}),
        ("zh", "我开通的网盘能放多少东西来着？", {"空间": ["两千GB"]}),
        ("zh", "电影会员和听书会员，我这边各是哪天自动续上？", {"提醒乙": ["电影", "二十号"], "提醒甲": ["听书", "六号"]}),
        ("zh", "我那个电影会员最多能让几台设备一起看？", {})
    ]),
    ({
        "Tuesday": "I covered Mina's Tuesday morning shift at the food pantry.",
        "Thursday": "Omar covered my Thursday evening shift at the food pantry.",
        "Sunday": "I filled in for Drew at the food pantry on Sunday afternoon.",
        "Monday": "Mina took over my Monday lunch shift at the food pantry.",
        "Sorting": "At Saturday's food drive, Sal sorted the canned goods.",
        "Front desk": "Bea checked in donors at Saturday's food drive.",
        "Dispatch": "At Saturday's food drive, Omar drove the van."
    }, [
        ("en", "Which shifts did other people cover for me at the pantry and who stepped in?", {"Thursday": ["Omar", "Thursday evening"], "Monday": ["Mina", "Monday lunch"]}),
        ("en", "Who was behind the wheel at our Saturday food drive?", {"Dispatch": ["Omar"]}),
        ("en", "Who did I fill in for at the pantry, and when was each shift?", {"Tuesday": ["Mina", "Tuesday morning"], "Sunday": ["Drew", "Sunday afternoon"]}),
        ("en", "How many cans did we collect at the food drive?", {}),
        ("en", "Remind me who handled donor check-in, sorting the cans, and driving on Saturday?", {"Front desk": ["Bea", "donors"], "Sorting": ["Sal", "canned goods"], "Dispatch": ["Omar", "van"]}),
        ("en", "When was the shift Mina took off my hands?", {"Monday": ["Monday lunch"]})
    ]),
    ({
        "客厅": "客厅的鱼缸里养着六条孔雀鱼。",
        "书房": "我在书房的鱼缸里养了九条红绿灯鱼。",
        "玄关": "玄关的小缸里只有一条斗鱼。",
        "日常甲": "客厅鱼缸每周换一次水。",
        "日常乙": "书房鱼缸每十天换一次水。",
        "缸底甲": "客厅那个鱼缸铺的是黑色火山石。",
        "缸底乙": "玄关的小鱼缸底下铺了一层白色细沙。"
    }, [
        ("zh", "书房那缸水隔多久得换一回？", {"日常乙": ["十天"]}),
        ("zh", "家里客厅、书房还有进门那儿，分别养了什么鱼，各有几条？", {"客厅": ["六条", "孔雀鱼"], "书房": ["九条", "红绿灯鱼"], "玄关": ["一条", "斗鱼"]}),
        ("zh", "客厅那个缸跟玄关的小缸底下分别铺的啥？", {"缸底甲": ["客厅", "火山石"], "缸底乙": ["玄关", "细沙"]}),
        ("zh", "书房鱼缸底下铺的是什么材料？", {}),
        ("zh", "客厅和书房的缸各是多久换一次水来着？", {"日常甲": ["客厅", "每周"], "日常乙": ["书房", "每十天"]}),
        ("zh", "玄关那缸里养的是哪种鱼啊？", {"玄关": ["斗鱼"]})
    ]),
    ({
        "Pattern": "The pattern for my knitted vest calls for five balls of yarn.",
        "Vest": "I ended up using four balls of yarn to knit the vest.",
        "Hat": "The knitted hat took just one ball of yarn.",
        "Blanket": "I used eight balls of yarn for the baby blanket.",
        "Ribbing": "I used 3 mm needles for the ribbing on the vest.",
        "Body": "I knit the main body of the vest on 5 mm needles.",
        "Trim": "The edge of the baby blanket is finished in moss stitch."
    }, [
        ("en", "How many balls of yarn actually went into the vest, the hat and the baby blanket?", {"Vest": ["vest", "four"], "Hat": ["hat", "one"], "Blanket": ["blanket", "eight"]}),
        ("en", "What size needles did I use to knit the hat?", {}),
        ("en", "What did the vest pattern say I'd need in balls of yarn versus what I ended up using?", {"Pattern": ["five"], "Vest": ["four"]}),
        ("en", "What stitch did I use round the edge of that baby blanket?", {"Trim": ["moss stitch"]}),
        ("en", "Which needle sizes did I use on the vest for the ribbing and for the main part?", {"Ribbing": ["ribbing", "3 mm"], "Body": ["body", "5 mm"]}),
        ("en", "What color yarn did I pick for the vest?", {})
    ])
]


if __name__ == "__main__":
    import runpy
    from pathlib import Path

    evaluator = runpy.run_path(str(Path(__file__).with_name("evaluate-recall.py")))
    evaluator["evaluate"](NEW)
