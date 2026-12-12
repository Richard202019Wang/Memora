// Separate challenge split. Each prompt group contains both a paraphrase and a language switch.
module.exports = [
  {
    notes: [
      ['Rail return', 'The railway reimbursed me 64 dollars for the delayed connection.'],
      ['Ticket desk', 'I repaid the railway 18 dollars for my ticket upgrade.'],
      ['Dinner', 'Maya reimbursed me 31 dollars for the team meal.']
    ],
    question: 'How much did the railway reimburse me?', answer: '$64.',
    positive: ['What did I get back from the railway in dollars?', '铁路公司给我退了多少钱？'],
    different: [['How much did I reimburse the railway?', [1]], ['铁路公司和玛雅各退给我多少钱？', [0, 2]]]
  },
  {
    notes: [
      ['传译安排', '阿诚负责把粤语翻成法语。'],
      ['回译安排', '法语译回粤语那部分由小叶负责。'],
      ['笔译', '阿诚写了中文版的传单。']
    ],
    question: '谁负责把粤语译成法语？', answer: '阿诚。',
    positive: ['粤语说完以后是谁接着用法语讲的？', 'Who translated from Cantonese into French?'],
    different: [['谁负责把法语译成粤语？', [1]], ['谁负责把粤语和法语互相翻译？', [0, 1]]]
  },
  {
    notes: [
      ['East wing', 'The east wing opens to visitors at 11 am.'],
      ['West wing', 'The west wing opens to visitors at 9 am.'],
      ['Main hall', 'The main hall closes to visitors at 5 pm.'],
      ['Staff hours', 'Staff may enter the east and west wings at 6 am.']
    ],
    question: 'What time do the east and west wings open to visitors?',
    selected: [0, 1], answer: 'East at 11 am and west at 9 am.',
    positive: ['When can guests first enter each wing, east and west?', '东翼和西翼几点向游客开放？'],
    different: [['What time do the east and west wings open to staff?', [3]], ['What time do the east and west wings close to visitors?', []]]
  },
  {
    notes: [
      ['阿禾的邀请', '阿禾婉拒了野餐邀请。'],
      ['子闵的回信', '子闵说他不能来野餐。'],
      ['吉米的回信', '吉米确认他会参加野餐。'],
      ['星野的邀请', '星野邀请我参加他的音乐会。']
    ],
    question: '我约去野餐的朋友中谁确定不来了？', selected: [0, 1], answer: '阿禾和子闵。',
    positive: ['有哪些人说他们没法来参加野餐？', 'Who turned down the picnic invitation?'],
    different: [['我约去野餐的朋友中谁确定来了？', [2]], ['谁邀请我去音乐会？', [3]]]
  },
  {
    notes: [
      ['Spring haul', 'In spring we harvested 36 kilograms of pears.'],
      ['Autumn haul', 'In autumn we harvested 21 kilograms of pears.'],
      ['Spring apples', 'Our spring apple harvest weighed 44 kilograms.']
    ],
    question: 'How many kilograms of pears did we pick in spring?', answer: '36 kilograms.',
    positive: ['What did our spring pear harvest weigh?', '春天总共摘了多少公斤梨？'],
    different: [['How many kilograms of pears did we pick in autumn?', [1]], ['How many kilograms of apples did we pick in spring?', [2]]]
  },
  {
    notes: [
      ['夜班车', '通宵班车去机场时从栎树街发车，晚上十一点出发。'],
      ['返程车', '通宵班车从机场回市区时在二号航站楼发车，凌晨三点出发。'],
      ['午间快线', '中午去机场的快线从枫林路发车。']
    ],
    question: '坐通宵班车去机场要在哪儿上车，几点出发？', answer: '晚上十一点到栎树街上车。',
    positive: ['夜里去赶飞机，通宵班车从哪儿走、什么时候开？', 'Where and when does the overnight shuttle depart for the airport?'],
    different: [['坐通宵班车从机场回来要在哪儿上车，几点出发？', [1]], ['坐通宵班车去机场要花多少钱？', []]]
  }
];
