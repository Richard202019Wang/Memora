"""Independent Phase 3 conversational benchmark, fixed before the first run."""
NEW = [
    ({
        "围巾": "过年我送了阿遥一条墨绿色围巾。",
        "茶杯": "我给小武挑的新年礼物是一套蓝釉茶杯。",
        "台灯": "阿遥送给我的新年礼物是一盏蘑菇台灯。",
        "棋盘": "小武过年送了我一副枫木棋盘。",
        "手表": "阿遥过生日那天，我送她一块银色手表。",
        "背包": "我给小武的生日礼物是个橙色双肩包。"
    }, [
        ("zh", "过年那会儿，我给阿遥和小武各送了啥来着？", {"围巾": ["阿遥", "围巾"], "茶杯": ["小武", "茶杯"]}),
        ("zh", "阿遥和小武送给我的新年礼物分别是啥呀？", {"台灯": ["阿遥", "台灯"], "棋盘": ["小武", "棋盘"]}),
        ("zh", "上次阿遥和小武过生日，我给他们各买了啥？", {"手表": ["阿遥", "手表"], "背包": ["小武", "双肩包"]}),
        ("zh", "我送阿遥那条围巾是啥颜色的？", {"围巾": ["墨绿色"]}),
        ("zh", "小武过年给我的棋盘是什么木头做的？", {"棋盘": ["枫木"]}),
        ("zh", "阿遥送我的台灯是哪家的牌子？", {})
    ]),
    ({
        "Check-in": "For the charity 10K, I need to check in at the bandstand by 7:15 am.",
        "Warm-up": "The 10K group warm-up starts at the bandstand at 7:40 am.",
        "Start": "The charity 10K starts at 8:05 am on Grove Avenue.",
        "Kids": "The children's fun run starts at 9:20 am on Birch Lane.",
        "Adult bib": "My race number for the 10K is 417.",
        "Junior bib": "Nina's bib for the children's fun run is 741.",
        "Finish": "The finish line for both races is next to the fountain."
    }, [
        ("en", "Where do the two races kick off and at what times?", {"Start": ["Grove Avenue", "8:05"], "Kids": ["Birch Lane", "9:20"]}),
        ("en", "What numbers are Nina and I wearing on race day again?", {"Adult bib": ["417"], "Junior bib": ["Nina", "741"]}),
        ("en", "For my 10K, when do I have to check in, warm up and actually start running?", {"Check-in": ["7:15"], "Warm-up": ["7:40"], "Start": ["8:05"]}),
        ("en", "Where should my family wait to see us cross the finish line?", {"Finish": ["fountain"]}),
        ("en", "How long is the kids' race in kilometres?", {}),
        ("en", "Did I note how much it cost to enter the 10K?", {})
    ]),
    ({
        "可可面糊": "做一盘可可饼干要用180克低筋面粉。",
        "可可调味": "可可饼干的方子里写了55克红糖。",
        "可可烘烤": "可可饼干用烤箱中层烤16分钟。",
        "椰蓉面糊": "一盘椰蓉饼干需要140克低筋面粉。",
        "椰蓉调味": "椰蓉饼干加35克白砂糖。",
        "椰蓉烘烤": "椰蓉饼干放烤箱上层烤12分钟。",
        "预热": "烤饼干之前先把烤箱预热10分钟。"
    }, [
        ("zh", "可可和椰蓉这两款饼干的面粉各得称多少？", {"可可面糊": ["180"], "椰蓉面糊": ["140"]}),
        ("zh", "我那两个饼干配方用的分别是哪种糖，各放几克？", {"可可调味": ["红糖", "55"], "椰蓉调味": ["白砂糖", "35"]}),
        ("zh", "想做盘椰蓉饼干，面粉、糖的分量还有烤多久都帮我翻一下。", {"椰蓉面糊": ["140"], "椰蓉调味": ["35"], "椰蓉烘烤": ["12"]}),
        ("zh", "可可味的那盘应该搁哪一层，烤多少分钟来着？", {"可可烘烤": ["中层", "16"]}),
        ("zh", "正式烤饼干之前要提前多久开烤箱？", {"预热": ["10"]}),
        ("zh", "椰蓉饼干的烤箱温度要调到多少度？", {})
    ]),
    ({
        "Birds": "I interviewed Jo about city birds for the podcast at Cedar Park.",
        "Rooftops": "Jo interviewed me about rooftop gardens for the podcast at Hill House.",
        "Harbor": "I interviewed Mateo about the harbor for the podcast at East Wharf.",
        "Birds release": "The city birds episode goes live on May 10.",
        "Rooftops release": "The rooftop gardens episode comes out on May 17.",
        "Harbor release": "The harbor episode is scheduled for release on May 24.",
        "Editing": "The editor needs the final audio for the harbor episode by May 19."
    }, [
        ("en", "Who did I interview for the podcast and what was each guest talking about?", {"Birds": ["Jo", "city birds"], "Harbor": ["Mateo", "harbor"]}),
        ("en", "When can people listen to each of the three episodes?", {"Birds release": ["May 10"], "Rooftops release": ["May 17"], "Harbor release": ["May 24"]}),
        ("en", "For the harbor episode, what's my deadline to send in the audio and when does it come out?", {"Editing": ["May 19"], "Harbor release": ["May 24"]}),
        ("en", "Where were we recording when Jo was the one asking me the questions?", {"Rooftops": ["Hill House"]}),
        ("en", "What date did I actually sit down with Mateo to record?", {}),
        ("en", "How long is the episode about city birds?", {})
    ]),
    ({
        "海报摊": "周末书市的插画海报在东厅的四号摊，摊主是小满。",
        "旧书摊": "小齐负责周末书市西厅的九号摊，卖二手小说。",
        "摊位费": "书市两天的摊位费合计是320元。",
        "印刷费": "书市用的宣传单一共印了500张，印刷花了86元。",
        "Entry": "Public admission to the weekend book fair starts at 10 am through the blue doors.",
        "Setup": "Book fair vendors can get in at 8 am through the loading dock.",
        "Closing": "The book fair closes to visitors at 6 pm."
    }, [
        ("zh", "书市卖海报和卖小说的各在几号摊，分别是谁看摊呀？", {"海报摊": ["四号", "小满"], "旧书摊": ["九号", "小齐"]}),
        ("zh", "这回书市租摊位和印宣传单分别花了多少？", {"摊位费": ["320"], "印刷费": ["86"]}),
        ("en", "When and where do the sellers get into the fair compared with regular visitors?", {"Setup": ["8 am", "loading dock"], "Entry": ["10 am", "blue doors"]}),
        ("en", "What's the latest I can stay at the book fair as a visitor?", {"Closing": ["6 pm"]}),
        ("zh", "书市发的那些宣传单，我当时一共印了几张？", {"印刷费": ["500"]}),
        ("en", "How much is an admission ticket for the book fair?", {})
    ])
]


VALIDATION = [
    ({
        "早餐": "搬家时我把烤面包机装在了3号箱。",
        "热饮": "电水壶装进了8号箱，外面贴着绿胶带。",
        "烘焙": "打蛋器放在12号箱里。",
        "餐具": "我把碗和盘子放进了贴着蓝胶带的5号箱。",
        "小件": "烤面包机的说明书单独收进了书房的红文件夹。",
        "拆箱": "剪胶带用的小剪刀在我的帆布包侧袋里。",
        "旧家": "搬走前电水壶一直放在冰箱顶上。"
    }, [
        ("zh", "新家这边要把烤面包机、电水壶和打蛋器找出来，得拆哪几个箱子啊？", {"早餐": ["烤面包机", "3号箱"], "热饮": ["电水壶", "8号箱"], "烘焙": ["打蛋器", "12号箱"]}),
        ("zh", "装水壶的箱子跟装碗的箱子各贴的啥颜色的胶带？", {"热饮": ["绿"], "餐具": ["蓝"]}),
        ("zh", "烤面包机本身和它的说明书分别被我收到哪儿去了？", {"早餐": ["3号箱"], "小件": ["书房", "红文件夹"]}),
        ("zh", "我想把箱子剪开，剪刀搁哪了来着？", {"拆箱": ["帆布包", "侧袋"]}),
        ("zh", "以前那套房子里，我平常把烧水的壶放哪儿呀？", {"旧家": ["冰箱顶上"]}),
        ("zh", "装打蛋器那个箱子上的胶带是什么颜色？", {})
    ]),
    ({
        "Herb": "I water the rosemary every four days.",
        "Fronds": "My fern needs water every two days.",
        "Succulent": "I water the jade plant every three weeks.",
        "Kitchen": "The rosemary sits in the south window in the kitchen.",
        "Bathroom": "I keep the fern in the east window in the bathroom.",
        "Clay": "The jade plant is in a terracotta pot on the hallway shelf.",
        "Glaze": "The fern is in a white ceramic pot."
    }, [
        ("en", "How often am I supposed to water the fern, the rosemary and the jade plant again?", {"Fronds": ["fern", "two days"], "Herb": ["rosemary", "four days"], "Succulent": ["jade", "three weeks"]}),
        ("en", "Which way do the windows face where I keep the fern and the rosemary?", {"Bathroom": ["fern", "east"], "Kitchen": ["rosemary", "south"]}),
        ("en", "What are the pots for the jade and the fern made of?", {"Clay": ["jade", "terracotta"], "Glaze": ["fern", "ceramic"]}),
        ("en", "Where in the house did I put that jade plant?", {"Clay": ["hallway shelf"]}),
        ("en", "How wide is the pot my fern's in?", {}),
        ("en", "What kind of fertilizer did I get for the rosemary?", {})
    ]),
    ({
        "筹备": "拍短片的分镜是小冉画的。",
        "现场": "这部短片由阿卓负责掌镜。",
        "后期": "短片的剪辑交给了乐乐。",
        "传文件": "我周一把短片的原始素材传给了乐乐。",
        "初版": "乐乐周四把短片的粗剪版发给了我。",
        "反馈": "我周五把修改意见发给了乐乐。",
        "外景": "短片的外景在银杏桥拍，约的是早上六点集合。",
        "内景": "短片的室内戏在白塔书屋拍，下午两点集合。"
    }, [
        ("zh", "咱们那部短片，画分镜、扛摄影机和剪片子各是谁负责的来着？", {"筹备": ["小冉"], "现场": ["阿卓"], "后期": ["乐乐"]}),
        ("zh", "我给乐乐传素材和发修改意见分别是周几啊？", {"传文件": ["周一", "素材"], "反馈": ["周五", "修改意见"]}),
        ("zh", "拍室内跟拍外景的集合时间和地点各是啥？", {"内景": ["白塔书屋", "下午两点"], "外景": ["银杏桥", "早上六点"]}),
        ("zh", "乐乐哪天把剪的第一版发给我的？", {"初版": ["周四"]}),
        ("zh", "拍短片那会儿谁负责收音来着？", {}),
        ("zh", "当时我们租白塔书屋拍片花了多少钱？", {})
    ]),
    ({
        "Ad one": "The seller listed the green bike for $270.",
        "Ad two": "The asking price for the silver bike was $340.",
        "Sale one": "I paid $225 for the green bike and picked it up at Elm Station.",
        "Sale two": "I bought the silver bike for $310 and collected it at Canal Park.",
        "Repair": "New brake pads for the silver bike cost $28.",
        "Size one": "The green bike has 26-inch wheels.",
        "Size two": "The silver bike has 20-inch wheels."
    }, [
        ("en", "What did I actually pay for each of those two bikes?", {"Sale one": ["green", "225"], "Sale two": ["silver", "310"]}),
        ("en", "Before we haggled, how much were they asking for the green one and the silver one?", {"Ad one": ["green", "270"], "Ad two": ["silver", "340"]}),
        ("en", "Remind me what size wheels are on each bike?", {"Size one": ["green", "26"], "Size two": ["silver", "20"]}),
        ("en", "Where did I meet up to collect the silver bike?", {"Sale two": ["Canal Park"]}),
        ("en", "How much did those replacement brake pads set me back?", {"Repair": ["28"]}),
        ("en", "How many gears has the green bike got?", {})
    ])
]


if __name__ == "__main__":
    import argparse
    import runpy
    from pathlib import Path

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--validation", action="store_true", help="Use the separate 24-question validation set.")
    args = parser.parse_args()
    evaluator = runpy.run_path(str(Path(__file__).with_name("evaluate-recall.py")))
    evaluator["evaluate"](VALIDATION if args.validation else NEW)
