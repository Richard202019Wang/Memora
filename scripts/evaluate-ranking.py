"""Repeat the 49-question regression suite or run the separate 12-question transfer check."""
import argparse
from pathlib import Path
import runpy

evaluation = runpy.run_path(str(Path(__file__).with_name("evaluate-recall.py")))

ADDITIONAL = [
    ({
        '借书': '从南岸图书馆借的《潮汐》要在六月十七日之前归还。',
        '续借': '从北区图书馆借的《群山》续借后要在七月二日之前归还。',
        '修车': '换自行车后轮内胎在松林车行花了38元。',
        '寄存': '在松林车行寄存自行车一晚需要12元。',
        '清洗': '洗胶卷去暗房巷的银盐社，周一休息。',
        '取件': '银盐社通知我周四下午三点以后可以拿底片。',
        '打印': '印照片去春风路的光影屋。',
    },[
        ('zh','我借的那两本书分别最晚啥时候得还呀？',{'借书':[('六月十七日','6月17日'), '潮汐'],'续借':[('七月二日','7月2日'),'群山']}),
        ('zh','那次骑车后胎坏了，换里面那圈橡胶花了多少来着？',{'修车':['38']}),
        ('zh','上次冲卷的铺子叫啥，哪天不开门？',{'清洗':['银盐社','周一']}),
        ('zh','我那卷胶片啥时候能去取啊？',{'取件':['周四',('三点','3点','15:00')]}),
        ('zh','给照片做冲印那家光影屋，周日几点关门？',{}),
        ('zh','南岸那本书如果超期了，每天罚多少？',{}),
    ]),
    ({
        'Inbound':'Our airport shuttle from the terminal to the hotel picks us up at Door 6 at 9 am.',
        'Outbound':'The shuttle back to the airport leaves the hotel lobby at 5 pm.',
        'Camping':'We reserved campsite C42 at Pine Ridge for two nights.',
        'Kayaks':'Kayak hire at Pine Ridge costs 28 dollars per hour.',
        'Dinner':'I booked dinner at Cedar Room for six people on Thursday.',
        'Lunch':'Our Friday lunch table for four is at Finch Kitchen.',
        'Keys':'备用车钥匙放在蓝色工具箱的底层。',
    },[
        ('en','Once we land, where and when do we meet our ride to the hotel?',{'Inbound':['Door 6',('9 am','9am','09:00')]}),
        ('en','On the way home, when does our lift leave the hotel for the airport?',{'Outbound':[('5 pm','5pm','17:00')]}),
        ('en','Which spot did we get for pitching the tent, and for how many nights?',{'Camping':['C42',('two nights','2 nights')]}),
        ('en','Where are we eating on Thursday and Friday, and how many seats did I book for each?',{'Dinner':['Cedar Room',('six','6')],'Lunch':['Finch Kitchen',('four','4')]}),
        ('en','Where should I look for the spare car key?',{'Keys':[('蓝色','blue'),('工具箱','toolbox','tool box'),('底层','bottom')]}),
        ('en','How much did we pay per night for the campsite?',{}),
    ]),
    ({
        **{name:f'The neighborhood cleanup volunteer at {name} is {person}.' for name,person in
           zip(['Willow','Maple','Birch','Elm','Oak','Cedar','Aspen','Pine'],['Iris','Noel','Mei','Ken','Ravi','Uma','Leo','Zoe'])},
        'Meeting':'The neighborhood cleanup planning meeting is on Saturday.',
        'Music':'The neighborhood concert volunteer at Birch is Felix.',
    },[
        ('en','Can you list everyone who volunteered for the neighborhood cleanup across all the sites?',
            {name:[person] for name,person in zip(['Willow','Maple','Birch','Elm','Oak','Cedar','Aspen','Pine'],['Iris','Noel','Mei','Ken','Ravi','Uma','Leo','Zoe'])})
    ])
]

TRANSFER = [
({
 '种子':'向日葵种子在木箱第二层，播种前泡水六小时。',
 '球茎':'郁金香球茎装在车库的白桶里。',
 '装裱':'给毕业证装框去青川画廊，装框费是95元。',
 '证件照':'证件照在山野照相馆拍的，花了60元。',
 'Piano':'The piano tuner is coming on Tuesday at 11 am.'
},[
 ('zh','我那些要种的向日葵搁哪了，得提前泡多久？',{'种子':['木箱','第二层','六小时']}),
 ('zh','花的球根我收在什么地方了？',{'球茎':['车库','白桶']}),
 ('zh','当初给毕业证配框找的哪家，多少钱来着？',{'装裱':['青川画廊','95']}),
 ('zh','上回拍证件照，摄影师叫什么？',{}),
 ('en','When should I be home to let the piano tuner in?',{'Piano':['Tuesday','11 am']}),
 ('en','Did I write down a phone number for the piano tuner?',{})
]),
({
 'Binoculars':'The binoculars I borrowed from Mara are due back on April 3.',
 'Tripod':'My borrowed tripod goes back to Theo on April 8.',
 'Dock':'The stargazing group meets at South Dock on Wednesdays.',
 'Garage':'Overnight parking near South Dock costs 14 dollars.',
 'Bags':'露营睡袋放在阁楼的红色箱子里。'
},[
 ('en','Who lent me the tripod?',{'Tripod':['Theo']}),
 ('en','When do I need to return the binoculars and the tripod respectively?',{'Binoculars':['April 3'],'Tripod':['April 8']}),
 ('en','Where does the group that watches the stars get together, and what day?',{'Dock':['South Dock','Wednesday']}),
 ('en','How much do they charge to join the stargazing group?',{}),
 ('zh','露营用的睡袋收在哪儿来着？',{'Bags':['阁楼','红色箱子']}),
 ('zh','睡袋是什么牌子的？',{})
])]

REGRESSION = evaluation["HOLDOUT"] + evaluation["SUITES"] + ADDITIONAL

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--transfer", action="store_true", help="Use the 12 separate questions")
    evaluation["evaluate"](TRANSFER if parser.parse_args().transfer else REGRESSION)
