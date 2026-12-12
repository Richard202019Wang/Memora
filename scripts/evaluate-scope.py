"""Exercise generic short-note evidence checks on isolated synthetic notebooks."""
import argparse
from pathlib import Path
import runpy

# The first round exposed false positives during combined evidence extraction.
NEW = [
    ({
        "发出": "我转给小唐260元，是周末民宿的定金。",
        "退回": "小唐退给我80元，是民宿多收的钱。",
        "租车": "我给阿文打了150元的租车押金。",
        "路费": "阿文把上次的过路费35元转给我了。",
        "住宿": "周末订的民宿在青藤巷十六号，周六下午两点入住。",
        "停车": "民宿附近的停车场每小时收费6元。"
    }, [
        ("zh", "出去玩那回，我一开始分别给小唐和阿文打了多少钱？", {"发出":["260"],"租车":["150"]}),
        ("zh", "我收到的两笔转账各是多少钱，都是为啥转给我的？", {"退回":["80","民宿"],"路费":["35","过路费"]}),
        ("zh", "民宿多付的那部分，小唐后来还我多少来着？", {"退回":["80"]}),
        ("zh", "周末到了地方几点能进房间？", {"住宿":["两点"]}),
        ("zh", "租车押金退给我是哪天？", {}),
        ("zh", "民宿管家手机号多少来着？", {})
    ]),
    ({
        "Linen": "For the linen curtains I measured the bedroom window at 146 cm wide.",
        "Living": "The living room window is 208 cm wide.",
        "Order": "I ordered 160 cm wide curtains for the bedroom from Blue Loom.",
        "Width": "I ordered 230 cm wide curtains for the living room from Sand Studio.",
        "Delivery": "Blue Loom expects to deliver on June 9.",
        "Installation": "The installer will hang both sets of curtains on June 13."
    }, [
        ("en", "What were my actual measurements for the two windows again?", {"Linen":["146"],"Living":["208"]}),
        ("en", "Which shops did I end up ordering the bedroom and living room curtains from?", {"Order":["Blue Loom"],"Width":["Sand Studio"]}),
        ("en", "How wide were the curtains I bought for where I sleep?", {"Order":["160"]}),
        ("en", "When's someone coming to put up my drapes?", {"Installation":["June 13"]}),
        ("en", "When is the Sand Studio order supposed to arrive?", {}),
        ("en", "Did I write down the height of the living room window?", {})
    ]),
    ({
        "借出": "我把自己的电钻借给了小林，约好月底还。",
        "借入": "我跟小林借了把折叠梯，下周一要还给她。",
        "借书": "乡村摄影那本书借给了阿健，周日来拿。",
        "工具": "装书架的六角扳手收在进门左边的抽屉里。",
        "架子": "新书架的安装图纸夹在绿色文件袋里。",
        "工具盒": "电钻的充电器还在阳台上的工具箱里。"
    }, [
        ("zh", "我借出去还没收回来的东西都在谁那儿？", {"借出":["电钻","小林"],"借书":["摄影","阿健"]}),
        ("zh", "装书架要用的那把工具和图纸分别放哪儿了？", {"工具":["抽屉"],"架子":["绿色","文件袋"]}),
        ("zh", "小林借给我的东西，我啥时候得还人家？", {"借入":["下周一"]}),
        ("zh", "想给钻头那个机器充电，去哪找充电器？", {"工具盒":["阳台","工具箱"]}),
        ("zh", "折叠梯最高能伸到几米啊？", {}),
        ("zh", "买书架一共花了多少钱？", {})
    ]),
    ({
        "Lesson": "My first pottery lesson was at Clay Corner on March 4.",
        "New studio": "The next ceramics class is at River Kiln on April 12.",
        "Pickup": "I can collect my finished mug from Clay Corner on March 28.",
        "Cost": "The March pottery workshop cost 42 dollars including materials.",
        "Enrollment": "I paid 58 dollars for the April ceramics class.",
        "Paint": "My watercolor lesson at Paper House is on April 19."
    }, [
        ("en", "Can you remind me where and when the March and April pottery classes are?", {"Lesson":["Clay Corner","March 4"],"New studio":["River Kiln","April 12"]}),
        ("en", "How much did I spend on each of the two clay workshops?", {"Cost":["42"],"Enrollment":["58"]}),
        ("en", "When can I go get that cup I made?", {"Pickup":["March 28"]}),
        ("en", "What's the name of the place I'm going to for my next ceramics session?", {"New studio":["River Kiln"]}),
        ("en", "How much was that watercolor lesson?", {}),
        ("en", "What time of day does the April ceramics class start?", {})
    ]),
    ({
        "Cove": "The ferry from North Pier to Pine Cove departs at 8:15 am from Gate 2.",
        "Pier": "The boat from Pine Cove back to North Pier leaves at 6:40 pm from Gate 5.",
        "Shuttle": "The free shuttle to North Pier stops outside Elm Library.",
        "Trails": "松湾岛上看落日去白石滩，看海鸟去北崖。",
        "Lunch": "松湾午饭预订了海螺小馆，十二点半到。",
        "Dinner": "回城后晚餐约在南街的竹里，晚上八点。"
    }, [
        ("en", "Which gates do I use on my way to Pine Cove and on the way back?", {"Cove":["Gate 2"],"Pier":["Gate 5"]}),
        ("zh", "出去玩那天中午和晚上各约的哪家店，几点？", {"Lunch":["海螺小馆","十二点半"],"Dinner":["竹里","八点"]}),
        ("en", "What's the departure time to get back from the cove?", {"Pier":["6:40"]}),
        ("zh", "想在岛上拍夕阳，之前存的推荐地点叫啥？", {"Trails":["白石滩"]}),
        ("en", "How much was the return boat ticket?", {}),
        ("zh", "海螺小馆的订位号是多少？", {})
    ])
]

# Questions withheld until the final reader was frozen.
ACCEPTANCE = [
    ({
        "出借": "我把蓝牙音箱借给小郑了，他说下周三还给我。",
        "租用": "找小郑租投影仪花了90块，得在周一还他。",
        "归还": "阿珍说周五能把我的相机还给我。",
        "镜头": "我从阿珍那借来的镜头，周日之前要给她送回去。",
        "维修": "给相机换电池花了120块，修好后去枫桥街拿。",
        "备用": "备用的充电线在书桌下面的藤筐里。"
    }, [
        ("zh","小郑跟阿珍都说哪天能把我的东西送回来呀？",{"出借":["音箱","周三"],"归还":["相机","周五"]}),
        ("zh","我得还给别人的设备分别要在什么时候还？",{"租用":["投影仪","周一"],"镜头":["镜头","周日"]}),
        ("zh","那台借来放电影的机器租金是多少啊？",{"租用":["90"]}),
        ("zh","相机用的电池换一次要多少来着？",{"维修":["120"]}),
        ("zh","我把那个音箱借出去的时候收了多少押金？",{}),
        ("zh","相机换电池的店几点关门来着？",{})
    ]),
    ({
        "Blue": "The blue suitcase weighs 13 kg with the hiking gear packed.",
        "Green": "My green suitcase weighs 16 kg after adding shoes.",
        "Limit": "The airline allows 20 kg per checked bag.",
        "Fee": "Adding a second checked bag costs 48 dollars.",
        "Train": "The train to the airport leaves from Union Station at 6:15 am.",
        "Bus": "On the way home the airport bus drops us at Town Hall at 9:20 pm."
    }, [
        ("en","Remind me what each of the two bags ended up weighing?",{"Blue":["13"],"Green":["16"]}),
        ("en","Where and when am I catching the train out and getting off the bus on the way back?",{"Train":["Union Station","6:15"],"Bus":["Town Hall","9:20"]}),
        ("en","What's the most they let me check per bag again?",{"Limit":["20"]}),
        ("en","Which one has the shoes in it and how heavy is it?",{"Green":["green","16"]}),
        ("en","How much was that ride from the airport back home?",{}),
        ("en","Did I jot down the dimensions of the blue case?",{})
    ]),
    ({
        "周六": "周六去石榴巷的木棉学堂上木工课，上午十点开课。",
        "周日": "周日的油画体验课在春台画室，下午一点半开始。",
        "木料": "木工课的材料包要65元，周六带现金。",
        "画笔": "油画课的画笔套装花了38元，颜料由画室提供。",
        "木工": "木工课学费已经付了220元，另算材料。",
        "作品": "去木棉学堂取成品的时间是下周二下午三点。"
    }, [
        ("zh","周末那两节课各是在哪上、几点开始呀？",{"周六":["木棉","十点"],"周日":["春台","一点半"]}),
        ("zh","学木工除了学费还有材料费吧，这两笔各是多少？",{"木工":["220"],"木料":["65"]}),
        ("zh","做好那个手工作品以后啥时候能拿走？",{"作品":["周二","三点"]}),
        ("zh","画画要用的那套笔我买成多少钱？",{"画笔":["38"]}),
        ("zh","油画体验课报名费是多少来着？",{}),
        ("zh","周六那课几点下课？",{})
    ]),
    ({
        "Vet": "The vet booked Milo's annual checkup for September 6 at Lakeside Clinic.",
        "Groomer": "Milo has a grooming appointment on September 9 at Happy Tails.",
        "Cat": "Pepper's checkup at Pine Veterinary is on September 15.",
        "Meals": "Milo gets 90 grams of dry food each morning.",
        "Supper": "Milo's evening portion is 70 grams of dry food.",
        "Peppers": "Pepper gets 50 grams of wet food in the morning."
    }, [
        ("en","What dates are the two pets due for their checkups and where do I take them?",{"Vet":["September 6","Lakeside"],"Cat":["September 15","Pine"]}),
        ("en","How much dry food do I give Milo in the morning and at night?",{"Meals":["90"],"Supper":["70"]}),
        ("en","Where did I book Milo in for a trim, and which day?",{"Groomer":["Happy Tails","September 9"]}),
        ("en","How big a breakfast does Pepper get?",{"Peppers":["50"]}),
        ("en","What size is Pepper's dinner serving?",{}),
        ("en","What time of day is Milo meant to see the vet?",{})
    ])
]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--acceptance", action="store_true", help="Run the separate 24-question acceptance set")
    args = parser.parse_args()
    evaluator = runpy.run_path(str(Path(__file__).with_name("evaluate-recall.py")))
    evaluator["evaluate"](ACCEPTANCE if args.acceptance else NEW)
