"""Replay the Phase 3 bilingual reading study on an isolated test server."""
import argparse
from pathlib import Path
import runpy


STRESS = [
    ({
        "废纸回收": "每周二早上，放在车库门口。",
        "玻璃瓶回收": "每周四下午，放在后巷路边。",
        "旧电池": "攒下来的废电池送到社区中心前台的回收桶。",
        "旧家电": "上门收旧冰箱约在下周五，师傅说到之前会打电话。"
    }, [
        ("zh", "家里那些旧报纸和空玻璃瓶都什么时候能收走啊？", {"废纸回收": ["周二早上"], "玻璃瓶回收": ["周四下午"]}),
        ("zh", "回收冰箱那人会提前联系我吗？", {"旧家电": ["打电话"]}),
        ("zh", "收旧冰箱要给师傅多少钱？", {}),
        ("zh", "要扔废纸、玻璃瓶还有旧电池，分别往哪儿送啊？", {"废纸回收": ["车库门口"], "玻璃瓶回收": ["后巷路边"], "旧电池": ["社区中心", "前台"]}),
        ("zh", "换下来的电池我该送去哪个地方回收来着？", {"旧电池": ["社区中心", "前台"]}),
        ("zh", "这周收玻璃瓶和下周来拉冰箱，分别是礼拜几呀？", {"玻璃瓶回收": ["周四"], "旧家电": ["周五"]})
    ]),
    ({
        "Laptop backup": "Every Sunday at noon on the red drive.",
        "Desktop backup": "Every Wednesday at midnight on the striped drive.",
        "Phone backup": "I copy my phone data to the green drive every Friday at six in the evening.",
        "Retired setup": "Before I bought the red drive, I used to back up my laptop on the silver one."
    }, [
        ("en", "Which drive was I using for the laptop before I got the red one?", {"Retired setup": ["silver"]}),
        ("en", "When do I back up my laptop and my desktop these days?", {"Laptop backup": ["Sunday", "noon"], "Desktop backup": ["Wednesday", "midnight"]}),
        ("en", "How much space is left on my phone backup drive?", {}),
        ("en", "Which drives do I use now for the laptop, the desktop and the phone?", {"Laptop backup": ["red"], "Desktop backup": ["striped"], "Phone backup": ["green"]}),
        ("en", "What time on Friday am I supposed to copy everything off my phone?", {"Phone backup": ["six", "evening"]}),
        ("en", "What did I back the laptop up to before, and what am I using now?", {"Retired setup": ["silver"], "Laptop backup": ["red"]})
    ]),
    ({
        "初稿": "我帮安安校对了她的法语简历。",
        "复核": "安安帮我把中文求职信翻成了法语。",
        "修改": "老范替我润色了英文简历，主要改的是工作经历那一栏。",
        "定稿": "我替老范改了他的英文求职信。"
    }, [
        ("zh", "我都帮谁看过求职材料，各帮人家改了啥？", {"初稿": ["安安", "法语简历"], "定稿": ["老范", "英文求职信"]}),
        ("zh", "我那份英文简历主要改了哪一块？", {"修改": ["工作经历"]}),
        ("zh", "安安的简历最后投给哪家公司了？", {}),
        ("zh", "之前帮我弄求职信和简历的各是谁来着？", {"复核": ["安安", "求职信"], "修改": ["老范", "简历"]}),
        ("zh", "我的法语求职信是哪天翻好的？", {}),
        ("zh", "我和安安互相帮忙的那次，谁帮谁做了什么？", {"初稿": ["我帮安安", "校对"], "复核": ["安安帮我", "翻成了法语"]})
    ]),
    ({
        "Mini produce box": "Six apples and two pears for $11.",
        "Family produce box": "Twelve apples and eight pears for $24.",
        "Add-on": "A bag of extra pears with the weekly farm order costs $5.",
        "Exchange": "I traded two of my apples for Jae's bunch of radishes after collecting my farm box."
    }, [
        ("en", "How many pears come in the mini box versus the family one?", {"Mini produce box": ["two pears"], "Family produce box": ["eight pears"]}),
        ("en", "What's the name of the farm we get those boxes from?", {}),
        ("en", "How much are the two box sizes and the extra bag of pears?", {"Mini produce box": ["$11"], "Family produce box": ["$24"], "Add-on": ["$5"]}),
        ("en", "Remind me what Jae gave me for those apples?", {"Exchange": ["radishes"]}),
        ("en", "How many pears are in the extra bag?", {}),
        ("en", "If I skip the extras, how many apples do I get in each size of produce box?", {"Mini produce box": ["Six apples"], "Family produce box": ["Twelve apples"]})
    ]),
    ({
        "恐龙厅": "自然博物馆的恐龙厅在二楼，镇馆的是一副完整的剑龙骨架。",
        "矿物厅": "一楼的矿物展厅里有一块紫水晶，工作人员说它是这个厅最重的展品。",
        "海洋厅": "自然博物馆三楼海洋厅的主展品是蓝鲸模型。",
        "儿童探索区": "儿童探索区也在二楼，孩子可以自己动手拼恐龙化石。",
        "导览上半场": "上午十点的讲解从恐龙厅门口集合出发。",
        "导览下半场": "下午两点的讲解在海洋厅的蓝鲸模型下面集合。",
        "借用": "我在博物馆南门旁的服务台领了语音导览机。",
        "归还": "出了最后一个展厅，把语音导览机还到了北门的自助柜。"
    }, [
        ("zh", "博物馆上午和下午那两场讲解分别几点在哪儿集合？", {"导览上半场": ["十点", "恐龙厅门口"], "导览下半场": ["两点", "蓝鲸模型下面"]}),
        ("zh", "那块紫水晶到底有多重？", {}),
        ("zh", "能让小朋友自己拼化石的地方在几层？", {"儿童探索区": ["二楼"]}),
        ("zh", "上回逛自然博物馆，导览机是在哪儿领的，又是在哪儿还的？", {"借用": ["南门", "服务台"], "归还": ["北门", "自助柜"]}),
        ("zh", "恐龙、矿物和海洋这三个展厅分别在几楼来着？", {"恐龙厅": ["二楼"], "矿物厅": ["一楼"], "海洋厅": ["三楼"]}),
        ("zh", "恐龙厅里那一整副骨架是哪种恐龙的呀？", {"恐龙厅": ["剑龙"]})
    ]),
    ({
        "Rain log": "The gauge in our yard caught 14 mm of rain on Saturday.",
        "Sunday rain": "Our backyard rain gauge held 6 mm after Sunday's showers.",
        "Forecast": "The local forecast had called for 22 mm of rain on Saturday.",
        "Across town": "The gauge at the school recorded 9 mm of rain on Saturday.",
        "Garden sensor": "The highest wind speed I measured in our yard on Saturday was 31 km/h.",
        "Roof sensor": "The school weather station recorded a top wind speed of 46 km/h on Saturday.",
        "Morning low": "Saturday's lowest temperature in our yard was 8 degrees, just before sunrise.",
        "Evening log": "On Sunday the temperature in our yard fell to 11 degrees by sunset."
    }, [
        ("en", "How much rain were we expecting Saturday, and how much did we actually get in the yard?", {"Forecast": ["22 mm"], "Rain log": ["14 mm"]}),
        ("en", "How cold did it get in our yard on Saturday morning?", {"Morning low": ["8 degrees"]}),
        ("en", "What were Saturday's strongest winds at home and over at the school?", {"Garden sensor": ["31 km/h"], "Roof sensor": ["46 km/h"]}),
        ("en", "Did I record how windy it got at school on Sunday?", {}),
        ("en", "Can you find the rainfall readings for our place on both days and the school on Saturday?", {"Rain log": ["14 mm"], "Sunday rain": ["6 mm"], "Across town": ["9 mm"]}),
        ("en", "What was the temperature out back at sunset Sunday?", {"Evening log": ["11 degrees"]})
    ]),
    ({
        "奶奶的出生地": "浙江湖州。",
        "外婆的出生地": "江苏扬州。",
        "爷爷的出生地": "安徽芜湖。",
        "迁居": "奶奶十六岁跟着家里人搬到了杭州，此后一直住在城西。",
        "求学": "外婆年轻时在南京念师范。",
        "工作": "爷爷在上海的纺织厂当过会计。",
        "家谱": "奶奶把那本手抄家谱交给了姑姑保管。",
        "相册": "姑姑把一本老相册交给奶奶，托她帮忙认认照片上的人。"
    }, [
        ("zh", "奶奶、外婆和爷爷，三个人各是在哪座城市出生的？", {"奶奶的出生地": ["湖州"], "外婆的出生地": ["扬州"], "爷爷的出生地": ["芜湖"]}),
        ("zh", "爷爷当年在上海那家厂干的是什么工作？", {"工作": ["会计"]}),
        ("zh", "奶奶是哪一年搬去杭州的？", {}),
        ("zh", "我奶奶和姑姑互相交给对方的都是什么东西？", {"家谱": ["奶奶把", "家谱", "姑姑"], "相册": ["姑姑把", "相册", "奶奶"]}),
        ("zh", "外婆念的那所师范学校全名叫什么？", {}),
        ("zh", "外婆出生的地方和她后来读师范的地方，分别是哪儿？", {"外婆的出生地": ["扬州"], "求学": ["南京"]})
    ]),
    ({
        "Early plan": "I originally offered to bring potato salad to the block potluck.",
        "Final dish": "I ended up bringing a tray of spinach pies to the block potluck instead.",
        "Dessert": "Nora brought a lemon tart to the block potluck.",
        "Side dish": "Cal brought roasted sweet potatoes to the block potluck.",
        "After dinner": "I packed up two slices of leftover lemon tart for Cal to take home.",
        "Takeaway": "Nora sent me home with a jar of her homemade plum jam.",
        "Folding chairs": "I brought four spare chairs to the potluck and carried them all home afterwards.",
        "Serving ware": "Cal brought a set of wooden serving spoons for the potluck."
    }, [
        ("en", "Which dish had I signed up for at first, and what did I actually take to the potluck?", {"Early plan": ["potato salad"], "Final dish": ["spinach pies"]}),
        ("en", "Who made the filling for my spinach pies?", {}),
        ("en", "What did I give Cal to take home and what did Nora give me to take home?", {"After dinner": ["lemon tart", "Cal"], "Takeaway": ["Nora", "plum jam"]}),
        ("en", "How many slices of tart did Cal leave with?", {"After dinner": ["two slices"]}),
        ("en", "What dishes did Nora, Cal and I each bring to the block potluck in the end?", {"Dessert": ["Nora", "lemon tart"], "Side dish": ["Cal", "sweet potatoes"], "Final dish": ["spinach pies"]}),
        ("en", "How many people showed up to the potluck?", {})
    ])
]


CONFIRMATION = [
    ({
        "东梯停运": "周二上午九点到十一点做例行保养。",
        "西梯停运": "周三下午两点到五点换门轨。",
        "货梯停运": "周六全天检修，家具要提前搬。",
        "东梯上次故障": "上周五东梯的楼层显示屏坏了，当天就修好了。"
    }, [
        ("zh", "这次东边和西边那两部电梯各是什么时候不能坐啊？", {"东梯停运": ["周二", "九点", "十一点"], "西梯停运": ["周三", "两点", "五点"]}),
        ("zh", "上回东梯出毛病，坏的是哪儿来着？", {"东梯上次故障": ["楼层显示屏"]}),
        ("zh", "货梯一次最多能拉多少公斤呀？", {}),
        ("zh", "西梯跟货梯这回分别哪天停用？", {"西梯停运": ["周三"], "货梯停运": ["周六"]})
    ]),
    ({
        "Brass fountain pen": "A fine nib with midnight blue ink.",
        "Ivory fountain pen": "A broad nib filled with rust red ink.",
        "Pocket fountain pen": "An extra fine nib with olive green ink.",
        "Old fill": "I used to put violet ink in the brass pen before I switched colors."
    }, [
        ("en", "Did I ever write down who made my ivory pen?", {}),
        ("en", "Which colors have I got in the brass and ivory pens now?", {"Brass fountain pen": ["midnight blue"], "Ivory fountain pen": ["rust red"]}),
        ("en", "What nibs did I go with for the brass one, the ivory one and the pocket pen?", {"Brass fountain pen": ["fine nib"], "Ivory fountain pen": ["broad nib"], "Pocket fountain pen": ["extra fine nib"]}),
        ("en", "What color was in my brass pen before I changed it?", {"Old fill": ["violet"]})
    ]),
    ({
        "首局": "周日的围棋赛第一局我赢了阿楠三目。",
        "次局": "第二局小满赢了我半目。",
        "末局": "第三局我赢了小许五目。",
        "旁桌": "小满在隔壁桌输给阿楠两目。",
        "复盘": "散场后小许带我复盘了第二局。"
    }, [
        ("zh", "下完棋以后是谁帮我看了第二盘来着？", {"复盘": ["小许"]}),
        ("zh", "我赢下来的那两盘分别是跟谁下的，各赢了多少？", {"首局": ["阿楠", "三目"], "末局": ["小许", "五目"]}),
        ("zh", "小满跟我、跟阿楠下的那两盘，各是谁赢了多少目？", {"次局": ["小满", "半目"], "旁桌": ["阿楠", "两目"]}),
        ("zh", "最后一局我拿的是黑子还是白子？", {})
    ]),
    ({
        "Orchard hive": "We harvested 14 jars of honey in June.",
        "Meadow hive": "We harvested 19 jars of honey in June.",
        "Late harvest": "The orchard hive gave us another 8 jars in August.",
        "Leftovers": "We had 6 jars left from last year's meadow harvest."
    }, [
        ("en", "How much honey did the orchard hive give us in June versus August, in jars?", {"Orchard hive": ["14 jars"], "Late harvest": ["8 jars"]}),
        ("en", "How many bees did we start the meadow hive with?", {}),
        ("en", "How many jars were still kicking around from last year's harvest?", {"Leftovers": ["6 jars"]}),
        ("en", "What was the June jar count for each of the two hives?", {"Orchard hive": ["14 jars"], "Meadow hive": ["19 jars"]})
    ]),
    ({
        "一楼扫地机": "每天上午十点启动，只吸尘。",
        "二楼扫地机": "每天下午三点启动，先吸尘再拖地。",
        "旧定时": "改时间之前，两台扫地机都是早上八点启动。",
        "一楼禁区": "一楼扫地机要绕开钢琴脚下的地毯。",
        "二楼禁区": "我给二楼扫地机划的禁区是婴儿床旁边那块软垫。",
        "一楼基站": "一楼的充电座在玄关长凳下面。",
        "二楼基站": "二楼的充电座藏在走廊尽头的矮柜下。"
    }, [
        ("zh", "改过定时以后，楼上楼下那俩扫地机现在分别几点开始干活？", {"一楼扫地机": ["上午十点"], "二楼扫地机": ["下午三点"]}),
        ("zh", "楼上的扫地机充一次电能用多久啊？", {}),
        ("zh", "我在一楼和二楼各划了哪块地方不让机器进去扫？", {"一楼禁区": ["钢琴", "地毯"], "二楼禁区": ["婴儿床", "软垫"]}),
        ("zh", "楼上那个扫地机是在哪儿充电的来着？", {"二楼基站": ["走廊", "矮柜"]})
    ]),
    ({
        "Friday raid leader": "Lena called the shots for our guild.",
        "Friday healer": "I kept the team alive as the healer.",
        "Friday tank": "Ivo tanked the boss for us.",
        "Saturday raid leader": "Ivo led our guild this time.",
        "Saturday healer": "Lena handled healing for the whole raid.",
        "Saturday tank": "I played the tank for the Saturday raid.",
        "Friday loot": "The boss dropped a silver cloak on Friday.",
        "Saturday loot": "I got a jade ring from Saturday's boss."
    }, [
        ("en", "What did I get from the boss on Saturday?", {"Saturday loot": ["jade ring"]}),
        ("en", "Who was leading our raids on Friday and Saturday again?", {"Friday raid leader": ["Lena"], "Saturday raid leader": ["Ivo"]}),
        ("en", "Which jobs did Lena, Ivo and I each have in the Saturday raid?", {"Saturday raid leader": ["Ivo", "led"], "Saturday healer": ["Lena", "healing"], "Saturday tank": ["tank"]}),
        ("en", "How many tries did it take to beat Friday's boss?", {})
    ])
]


SEMANTIC = [
    ({
        "合唱团原排练表": "调整之前，周一和周三都在小礼堂练歌。",
        "周一排练新安排": "晚上七点在琴房集合。",
        "周三排练新安排": "下午五点半去舞蹈室。",
        "周五彩排": "周五晚上六点全团到大剧院走台。",
        "领唱": "这次演出开场曲由晓彤领唱。",
        "伴奏": "开场那首歌是阿乐弹钢琴伴奏。"
    }, [
        ("zh", "排练表改了以后，礼拜一跟礼拜三各去哪儿练、几点到啊？", {"周一排练新安排": ["晚上七点", "琴房"], "周三排练新安排": ["下午五点半", "舞蹈室"]}),
        ("zh", "这次开场那首，谁带头唱、谁弹琴来着？", {"领唱": ["晓彤"], "伴奏": ["阿乐", "钢琴"]}),
        ("zh", "排练换地方之前我们都在哪儿练歌啊？", {"合唱团原排练表": ["小礼堂"]}),
        ("zh", "周五走台几点能结束？", {}),
        ("zh", "现在周三练歌和周五走台分别是几点开始？", {"周三排练新安排": ["下午五点半"], "周五彩排": ["晚上六点"]}),
        ("zh", "合唱团礼拜五去哪儿彩排呀？", {"周五彩排": ["大剧院"]})
    ]),
    ({
        "First firing": "The clay bowls went into the small kiln at 950 degrees Celsius.",
        "Blue batch": "The blue bowls came out of the glaze firing with tiny pinholes inside.",
        "Green batch": "The green bowls had glaze running down the outside after the glaze firing.",
        "Second firing": "I used the big kiln at 1220 degrees Celsius for the glaze firing.",
        "Practice tiles": "My test tiles came out of the big kiln with a smooth finish.",
        "Packing up": "I wrapped the green bowls in old towels and put them on the top shelf."
    }, [
        ("en", "What went wrong with the blue bowls compared with the green ones after glazing?", {"Blue batch": ["pinholes", "inside"], "Green batch": ["running down", "outside"]}),
        ("en", "How long did I let the bowls cool before opening the kiln?", {}),
        ("en", "Which kiln did I use first for the bowls and which one did I use to set the glaze?", {"First firing": ["small kiln"], "Second firing": ["big kiln"]}),
        ("en", "Where did I stash the green bowls once they were wrapped?", {"Packing up": ["top shelf"]}),
        ("en", "How hot did I fire the bowls the first and second time, in Celsius?", {"First firing": ["950 degrees"], "Second firing": ["1220 degrees"]}),
        ("en", "How many blue bowls did I make in that batch?", {})
    ]),
    ({
        "寄往杭州": "我给阿澄寄了一条羊毛围巾。",
        "杭州来件": "阿澄寄给我一套木头印章。",
        "转寄": "阿澄把一本旧画册寄给了小北。",
        "寄往苏州": "我给小北寄了两卷黑白胶片。",
        "苏州来件": "小北给我寄了一个皮质相机包。",
        "快递费": "寄给小北的胶片花了我十二元运费。"
    }, [
        ("zh", "阿澄给小北寄的那件东西是什么？", {"转寄": ["旧画册"]}),
        ("zh", "这阵子我从阿澄和小北那儿分别收到了些什么？", {"杭州来件": ["阿澄", "木头印章"], "苏州来件": ["小北", "相机包"]}),
        ("zh", "寄围巾那一单运费多少钱？", {}),
        ("zh", "我寄给阿澄的是什么，阿澄寄回来给我的又是什么？", {"寄往杭州": ["羊毛围巾"], "杭州来件": ["木头印章"]}),
        ("zh", "这几件快递里，阿澄寄给我的和寄给小北的各是什么呀？", {"杭州来件": ["木头印章"], "转寄": ["旧画册"]}),
        ("zh", "小北送我的相机包是什么颜色？", {})
    ]),
    ({
        "Outbound ferry": "We sail from Pier 3 at 8 am on Thursday.",
        "Return ferry": "We leave the island at 6 pm on Sunday from the east dock.",
        "Cancelled booking": "Our original Monday morning boat home was cancelled.",
        "Getting to the pier": "Ravi is driving us to the ferry on Thursday.",
        "Pickup on the mainland": "Jo will meet us with the van when we get back on Sunday.",
        "Crossing time": "The ferry takes 45 minutes each way.",
        "Getting around": "I booked a pair of bikes for Friday on the island."
    }, [
        ("en", "Who's giving us a lift to catch the boat and who's picking us up when we're back?", {"Getting to the pier": ["Ravi"], "Pickup on the mainland": ["Jo"]}),
        ("en", "How long are we actually on the water each way?", {"Crossing time": ["45 minutes"]}),
        ("en", "How much were the two bike rentals?", {}),
        ("en", "For the island trip, where and when do we board on the way out and on the way home now?", {"Outbound ferry": ["Pier 3", "8 am", "Thursday"], "Return ferry": ["east dock", "6 pm", "Sunday"]}),
        ("en", "Which day did I reserve the bikes for?", {"Getting around": ["Friday"]}),
        ("en", "What day were we originally taking the ferry back and what day are we sailing back instead?", {"Cancelled booking": ["Monday"], "Return ferry": ["Sunday"]})
    ]),
    ({
        "红车保养": "换刹车线收了四十元。",
        "蓝车保养": "换后轮内胎收了三十五元。",
        "白车保养": "给链条除锈花了二十元。",
        "红车取车": "老板说周四中午可以骑走。",
        "蓝车取车": "周六上午才能去店里拿。",
        "旧报价": "修车前师傅估计蓝车换内胎要五十元。",
        "新车铃": "我自己网购了一个铜车铃装在红车上，花了十五元。"
    }, [
        ("zh", "红蓝白那三辆自行车这次各修了什么，店里实际收了多少？", {"红车保养": ["刹车线", "四十元"], "蓝车保养": ["内胎", "三十五元"], "白车保养": ["链条", "二十元"]}),
        ("zh", "红车上那个铃铛是什么材质的？", {"新车铃": ["铜车铃"]}),
        ("zh", "蓝车换胎一开始报的价跟后来实际付的分别是多少？", {"旧报价": ["五十元"], "蓝车保养": ["三十五元"]}),
        ("zh", "白车什么时候能从修车铺取回来？", {}),
        ("zh", "红车和蓝车我得分别什么时候去拿来着？", {"红车取车": ["周四中午"], "蓝车取车": ["周六上午"]}),
        ("zh", "师傅原先估计给蓝车换个内胎得花多少？", {"旧报价": ["五十元"]})
    ]),
    ({
        "Episode one": "Mira interviewed me about living above a bakery.",
        "Episode two": "I interviewed Cal about his night shift at the aquarium.",
        "Episode three": "Cal interviewed Mira about her first year as a pilot.",
        "Rough cut": "Mira trimmed the pauses in the first episode.",
        "Music": "I played the opening tune on a ukulele for the second episode.",
        "Sound check": "Cal fixed the hiss on my microphone before the first recording.",
        "Live show": "At the live show I interviewed Mira about growing up on a farm."
    }, [
        ("en", "Who hosted the interview and who was the guest in each of the first three episodes?", {"Episode one": ["Mira interviewed me"], "Episode two": ["I interviewed Cal"], "Episode three": ["Cal interviewed Mira"]}),
        ("en", "How many listeners did episode two get in its first week?", {}),
        ("en", "What did Cal ask Mira about on the podcast and what did I ask her about at the live show?", {"Episode three": ["first year", "pilot"], "Live show": ["farm"]}),
        ("en", "Who got rid of that noise on my mic before we recorded?", {"Sound check": ["Cal"]}),
        ("en", "What did I talk about as a guest in the first episode, and what did my guest talk about in the second?", {"Episode one": ["bakery"], "Episode two": ["night shift", "aquarium"]}),
        ("en", "Where did we record our third episode?", {})
    ])
]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--stress", dest="cases", action="store_const", const=STRESS,
                       help="Use the earlier 48-question stress set.")
    group.add_argument("--semantic", dest="cases", action="store_const", const=SEMANTIC,
                       help="Use the 36-question semantic reading set.")
    args = parser.parse_args()
    evaluator = runpy.run_path(str(Path(__file__).with_name("evaluate-recall.py")))
    evaluator["evaluate"](args.cases or CONFIRMATION)
