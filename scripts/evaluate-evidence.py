"""Independent bilingual evaluation fixed before the new reader was implemented."""
FRESH = [
    ({
        '取衣': '周六上午十点以后去如意巷的素裁取大衣。',
        '送洗': '上周二把大衣送到如意巷的素裁，干洗花了72元。',
        '袖口': '改短西装袖口在白桥的针线坊，手工费45元。',
        '取西装': '针线坊让我周五下午四点过去拿西装。',
        '开门': '针线坊每天早上八点开门。',
        '鞋': '旧皮鞋交给了南门的老李，周六上午十一点拿。'
    }, [
        ('zh', '西装跟大衣哪天能拿，都是几点来着？', {'取西装':['周五','四点'], '取衣':['周六','十点']}),
        ('zh', '帮我翻翻，洗大衣和改袖子分别花了多少？', {'送洗':['72'], '袖口':['45']}),
        ('zh', '那件西装说让我啥时候去取来着？', {'取西装':['周五','四点']}),
        ('zh', '之前帮我把袖子剪短的那家店在哪儿？', {'袖口':['白桥']}),
        ('zh', '素裁的联系电话存了吗？', {}),
        ('zh', '老李修鞋收了我多少钱？', {})
    ]),
    ({
        'Kite': 'I mailed the kite to Noor using parcel code VX318.',
        'Kite delivery': 'The kite was delivered to Noor on Monday.',
        'Puzzles': 'Ari sent me puzzles under tracking number CL490.',
        'Boards': 'The board games I sent Ari have tracking number CL409.',
        'Arrival': 'The board games reached Ari on Wednesday.',
        'Stamps': 'I bought a sheet of twelve butterfly stamps at the main post office.'
    }, [
        ('en', 'What tracking numbers did I get for the stuff I sent to Noor and Ari?', {'Kite':['VX318'], 'Boards':['CL409']}),
        ('en', 'Which days did the kite and the board games actually get there?', {'Kite delivery':['Monday'], 'Arrival':['Wednesday']}),
        ('en', 'What was the code for the package coming from Ari?', {'Puzzles':['CL490']}),
        ('en', 'When did Noor receive my gift?', {'Kite delivery':['Monday']}),
        ('en', 'How much did it cost to ship those board games?', {}),
        ('en', 'What day did the puzzles arrive at my place?', {})
    ]),
    ({
        '试音': '合唱团试音安排在周日的艺术楼302室。',
        '彩排': '合唱团正式演出前的彩排在周三晚上七点，地点是北厅。',
        '演出': '合唱团周四晚上八点在星光剧院登台。',
        '灯光': '灯光组周三下午五点去北厅调灯。',
        '导师': '这学期教我声乐的老师是林秋。',
        '灯光老师': '负责舞台照明培训的老师叫郭洋。'
    }, [
        ('zh', '彩排和正式上台，分别啥时去哪儿？', {'彩排':['周三','七点','北厅'], '演出':['周四','八点','星光剧院']}),
        ('zh', '教唱歌和教灯光的两位老师叫什么来着？', {'导师':['林秋'], '灯光老师':['郭洋']}),
        ('zh', '合唱团选人的时候我要去哪个房间？', {'试音':['302']}),
        ('zh', '那天灯光组得几点到北厅干活？', {'灯光':['五点']}),
        ('zh', '林老师一节声乐课收多少钱？', {}),
        ('zh', '星光剧院那场演出几点散场？', {})
    ]),
    ({
        'Swim': 'My pool pass expires on August 21.',
        'Climb': 'The climbing gym membership runs out on September 5.',
        'Climb renewal': 'Renewing the climbing membership costs 68 dollars per month.',
        'Swim renewal': 'The monthly pool renewal is 39 dollars.',
        'Guest': 'A guest pass for the pool is 12 dollars.',
        'Climb hours': 'The climbing gym closes at 10 pm on weekdays.',
        'Locker': '泳池更衣柜的备用腕带放在蓝色背包里。'
    }, [
        ('en', 'How long do I have left on my passes, as in the expiry dates for swimming and climbing?', {'Swim':['August 21'], 'Climb':['September 5']}),
        ('en', 'What would I pay each month to renew each of my two sports memberships?', {'Swim renewal':['39'], 'Climb renewal':['68']}),
        ('en', 'How much to bring a friend along to swim?', {'Guest':['12']}),
        ('en', 'Where did I tuck away the spare wristband for the pool locker?', {'Locker':[('蓝色','blue'), ('背包','backpack','bag')]}),
        ('en', 'When does the pool close on Sundays?', {}),
        ('en', 'Did I note the cost of a one-day guest ticket at the climbing place?', {})
    ])
]


if __name__ == "__main__":
    import runpy
    from pathlib import Path

    evaluator = runpy.run_path(str(Path(__file__).with_name("evaluate-recall.py")))
    evaluator["evaluate"](FRESH)
