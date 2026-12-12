// Frozen synthetic holdout, now used for regression coverage.
// Follow the same setup as correction-trial.cjs. Optional TRIAL_OUTPUT writes a JSON report.
// These 34 prompts exclude exact repeats. Treat further runs as regression checks.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {client, origin} = require('./support.cjs');
assert.equal(origin, 'http://127.0.0.1:18150');
const cases = [
  {
    notes: [
      ['Ridge map', 'On the 1:25000 trail map, the footbridge is marked by a purple triangle.'],
      ['County map', 'On the 1:50000 trail map, the footbridge is marked by a yellow circle.'],
      ['Ridge campground', 'On the 1:25000 trail map, the campground is a green star.']
    ],
    question: 'Which symbol marks the footbridge on the 1:25000 trail map?', answer: 'A purple triangle.',
    positive: ['I have the 1:25000 map open. What should I look for to spot the footbridge?', '比例尺一比两万五的徒步图上，人行桥是用什么标的？'],
    different: [['Which symbol marks the footbridge on the 1:50000 trail map?', [1]], ['在那张 1:25000 的徒步图上，营地是什么标记？', [2]]]
  },
  {
    notes: [
      ['走到码头', '从灯塔走到码头，要在石墙那里左转。'],
      ['走回灯塔', '从码头回灯塔，在石墙那里右转。'],
      ['自行车道', '从灯塔骑自行车去码头，经过石墙也继续直行。']
    ],
    question: '从灯塔走路去码头，走到石墙应该往哪边拐？', answer: '左转。',
    positive: ['我从灯塔步行去码头，石墙那儿是向左还是向右呀？', 'Walking to the pier from the lighthouse, which way do I turn at the stone wall?'],
    different: [['从码头走路去灯塔，走到石墙应该往哪边拐？', [1]], ['从灯塔骑车去码头，碰到石墙咋走？', [2]]]
  },
  {
    notes: [
      ['Six cups', 'For six servings of chai I use 3 cardamom pods.'],
      ['Twelve cups', 'For twelve servings of chai I use 5 cardamom pods.'],
      ['Black pepper', 'For six servings of chai I use 7 peppercorns.']
    ],
    question: 'How many cardamom pods go in the chai for six people?', answer: '3 pods.',
    positive: ['Making six portions of chai. Remind me how much cardamom to throw in?', '煮六人份的印度奶茶，要加几颗小豆蔻来着？'],
    different: [['How many cardamom pods go in the chai for twelve people?', [1]], ['How many cloves go in the chai for six people?', []]]
  },
  {
    notes: [
      ['两张黑胶', '《蓝房子》这张黑胶是温宁借给我的。'],
      ['借出去的唱片', '我把《绿岛》这张黑胶借给温宁了。'],
      ['周末试听', '《黄昏》是我借给周原的黑胶唱片。']
    ],
    question: '温宁借给我的黑胶叫什么？', answer: '《蓝房子》。',
    positive: ['我从温宁那拿来听的那张唱片，名字突然想不起来了。', 'What was the record I borrowed from Wen Ning called?'],
    different: [['我借给温宁的黑胶叫什么？', [1]], ['温宁借给我的黑胶什么时候得还？', []]]
  },
  {
    notes: [
      ['Viola setup', 'The viola case is stored in locker 17.'],
      ['Oboe setup', 'The oboe case is stored in locker 41.'],
      ['Cello setup', 'The cello case is stored in locker 22.']
    ],
    question: 'Which lockers hold the viola and oboe cases?', selected: [0,1], answer: 'Viola in 17 and oboe in 41.',
    positive: ['I need both cases, oboe and viola. What locker numbers should I open?', '双簧管盒和中提琴盒分别在几号柜？'],
    different: [['Which lockers hold the viola and cello cases?', [0,2]], ['Just the viola case this time, which locker is it in?', [0]]]
  },
  {
    notes: [
      ['陶艺室白班', '陶艺室上午的值班人是夏川。'],
      ['陶艺室晚班', '陶艺室晚上的值班人是安蓝。'],
      ['版画室晚班', '版画室晚上的值班人是江铃。']
    ],
    question: '陶艺室上午和晚上分别是谁值班？', selected: [0,1], answer: '上午夏川，晚上安蓝。',
    positive: ['帮我回忆下，陶艺室早班和晚班都安排了谁？', 'Who covers the morning and evening shifts in the pottery studio?'],
    different: [['陶艺室和版画室晚上分别是谁值班？', [1,2]], ['陶艺室下午是谁值班？', []]]
  },
  {
    notes: [
      ['Cloud blanket', 'For the cloud blanket, I set aside 80 grams of the sky blue yarn.'],
      ['Spare blue', 'I saved 18 grams of sky blue yarn for the scarf.'],
      ['Spare grey', 'For the cloud blanket I put aside 120 grams of grey yarn.']
    ],
    question: 'How much sky blue yarn did I reserve for the cloud blanket?', answer: '80 grams.',
    positive: ['For that blanket with clouds on it, how many grams of the sky blue did I put away?', '织云朵毯留了多少克天蓝色毛线？'],
    different: [['How much grey yarn did I reserve for the cloud blanket?', [2]], ['How much did the sky blue yarn for the cloud blanket cost?', []]]
  },
  {
    notes: [
      ['字幕版本', '小组放映的短片《山谷》有西班牙语字幕。'],
      ['配音版本', '小组放映的短片《山谷》配音用的是葡萄牙语。'],
      ['另一部短片', '短片《海港》有意大利语字幕。']
    ],
    question: '小组放的《山谷》字幕是什么语言？', answer: '西班牙语。',
    positive: ['那部叫《山谷》的短片，屏幕下方的字是哪国语言呀？', 'Which language were the subtitles in for the short film Valley?'],
    different: [['小组放的《山谷》配音是什么语言？', [1]], ['《海港》跟《山谷》两部短片的字幕分别是什么语言？', [0,2]]]
  }
];
const prompts = cases.flatMap(({selected = [0], positive, different}, i) => [
  ...positive.map((q,j) => [j ? 'crossLanguage' : 'sameLanguage', i, q, selected]),
  ...different.map(([q,refs]) => [refs.length ? 'different' : 'missing', i, q, refs])
]);
prompts.push(['unrelated',null,'Where did I put my spare house keys?',[]], ['unrelated',null,'我给小狗买的雨衣是什么尺寸？',[]]);
const hash = createHash('sha256').update(JSON.stringify({cases,prompts})).digest('hex');
const sorted = arr => [...arr].sort((a,b) => a-b);
const keys = ['baseline', 'corrected'];
const runs = [];
const summary = {};
function snapshot() {
  for (const kind of [...new Set(prompts.map(v => v[0])), 'all']) {
    const rows = runs.filter(r => kind === 'all' || r.kind === kind);
    const r = summary[kind] = {count: rows.length};
    for (const key of keys) {
      const x = rows.map(v => v[key]);
      const times = x.map(v => v.ms).sort((a,b) => a-b);
      const n = times.length;
      r[key] = {
        exactSources: x.filter(v => v.sourcesCorrect).length, correctReuse: x.filter(v => v.correctionCorrect).length,
        incorrectReuse: x.filter(v => v.usedCorrection && !v.correctionCorrect).length, abstain: x.filter(v => v.status === 'insufficient').length,
        sourceHits: x.reduce((a,v) => a+v.hits,0), returnedSources: x.reduce((a,v) => a+v.labels.length,0), expectedSources: rows.reduce((a,v) => a+v.expected.length,0),
        medianMs: n ? (times[Math.floor(n / 2)] + times[Math.floor((n - 1) / 2)]) / 2 : null, p95Ms: times[Math.ceil(n*0.95)-1], maxMs: times[n-1]};
    }
  }
  if (process.env.TRIAL_OUTPUT) fs.writeFileSync(process.env.TRIAL_OUTPUT, JSON.stringify({hash, cases, prompts, summary, runs},null,2));
}
async function main() {
  assert.equal(hash, 'b32fedb56d7201711cbf1c5a0a404553db46aafc89e3e1c807ec7078e76e82f3',
    'Keep the original holdout fixed. New prompts belong in a separate trial.');
  console.log('Frozen:', hash, 'queries:', prompts.length);
  assert.equal(new Set([...prompts.map(v=>v[2]), ...cases.map(v=>v.question)]).size,prompts.length+cases.length);
  snapshot();
  const clients = {};
  const corrections = [];
  try {
    for (const key of keys) {
      const user = clients[key] = await client();
      await user.register();
      user.ids = [];
      for (const test of cases) {
        const ids = [];
        for (const [title, content] of test.notes) ids.push((await user.api('memories', 'POST', {title,content},201)).id);
        user.ids.push(ids);
      }
      await user.ready(user.ids.flat());
    }
    for (const [i,{question,answer,selected=[0]}] of cases.entries()) {
      const ids = clients.corrected.ids[i];
      const sourceIds = selected.map(j => ids[j]);
      const rejectedIds = ids.filter(id => !sourceIds.includes(id));
      const record = await clients.corrected.api('assistant/feedback', 'POST', {question,kind:'correction',answer,sourceIds,rejectedIds});
      assert.deepEqual(sorted(record.sources.map(v => v.id)),sorted(sourceIds));
      corrections.push(record.id);
    }
    for (const [kind,i,question,refs] of prompts) {
      const language = /\p{Script=Han}/u.test(question) ? 'zh' : 'en';
      const positive = kind === 'sameLanguage' || kind === 'crossLanguage';
      const row = {kind,language,question,expected:refs.map(j => cases[i].notes[j][0])};
      for (const key of runs.length%2 ? keys : [...keys].reverse()) {
        const user = clients[key];
        const t = performance.now();
        const response = await user.ask(question,language);
        const ms = Math.round(performance.now()-t);
        const ids = response.findings.map(v => v.source.id);
        const goal = refs.map(n => user.ids[i][n]);
        assert.ok(ids.every(id => user.ids.flat().includes(id)));
        const usedCorrection = response.correction?.id != null;
        const correctionCorrect = positive && usedCorrection && response.correction.id === corrections[i] && response.correction.answer === cases[i].answer;
        if (key === 'baseline') assert.equal(usedCorrection,false);
        const labels = response.findings.map(v => v.source.title);
        const text = response.findings.map(v => v.text);
        // A saved written answer takes precedence over generated prose about individual sources.
        const directEvidence = response.findings.every(v => v.text === v.source.quote);
        row[key] = {labels,text,ms,directEvidence,status:response.status, hits:goal.filter(id=>ids.includes(id)).length,
          sourcesCorrect:JSON.stringify(sorted(ids))===JSON.stringify(sorted(goal)),usedCorrection,correctionCorrect,correctionAnswer:response.correction?.answer};
      }
      runs.push(row);
      snapshot();
      console.log(runs.length,kind,row.baseline.sourcesCorrect,row.corrected.sourcesCorrect,row.corrected.usedCorrection,question);
    }
    console.log(JSON.stringify(summary,null,2));
    assert.equal(summary.all.corrected.incorrectReuse, 0, 'A correction crossed intent boundaries');
    assert.ok(summary.all.corrected.correctReuse > 0, 'No saved answers were reused');
    for (const row of runs) {
      if (row.corrected.correctionAnswer?.trim()) {
        assert.ok(row.corrected.directEvidence, 'Generated text appeared beside a written correction for ' + row.question);
      }
    }
  } finally {
    for (const user of Object.values(clients)) await user.http.dispose();
  }
}
main().catch(error => {console.error(error);process.exitCode=1;});
