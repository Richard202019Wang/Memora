// Paired, bilingual source and correction checks using isolated accounts.
const assert = require('node:assert/strict');
const {writeFileSync} = require('node:fs');
const {client, base} = require('./support.cjs');

// Each case contains a correction, two equivalent questions and two close alternatives.
// Indices refer to the correct sources in that case. No product logic imports these fixtures.
const cases = process.argv.includes('--challenge') ? require('./challenge-cases.cjs') : [
  {
    language: 'en',
    notes: [
      ['Inbound print', 'Noah mailed me the blue screen print on Tuesday.'],
      ['Outgoing print', 'I sent Noah the red woodcut on Friday.']
    ],
    question: 'Which print did Noah send me?', answer: 'The blue screen print.',
    positive: ['What print did I get from Noah?', 'Which piece of art did Noah mail to me again?'],
    different: [['Which print did I send Noah?', [1]], ['When did Noah send me a print?', [0]]]
  },
  {
    language: 'zh',
    notes: [
      ['修表取件', '我和师傅约好星期六下午两点半取回那块怀表。'],
      ['怀表送修', '我星期二早上九点把怀表交给师傅了。']
    ],
    question: '我什么时候去取怀表？', answer: '星期六下午两点半。',
    positive: ['拿回怀表约的是几点来着？', '师傅说哪天几点去拿那块怀表？'],
    different: [['我什么时候把怀表送去修的？', [1]], ['我取怀表的时候得付多少钱？', []]]
  },
  {
    language: 'en',
    notes: [
      ['Calligraphy', 'The calligraphy workshop moved to Juniper Hall.'],
      ['Bookbinding', 'The bookbinding workshop now meets in Cedar Room.'],
      ['Previous venue', 'Last year, both workshops were held at the Annex.']
    ],
    question: 'Where are the calligraphy and bookbinding workshops held now?',
    selected: [0, 1], answer: 'Calligraphy at Juniper Hall and bookbinding in Cedar Room.',
    positive: ['Where do we meet for bookbinding and calligraphy these days?', 'Remind me of the current venues for calligraphy and bookbinding.'],
    different: [['Where were the calligraphy and bookbinding workshops held last year?', [2]], ['Where is the bookbinding workshop held now?', [1]]]
  },
  {
    language: 'zh',
    notes: [
      ['东区', '东区排球队的队长叫阿文。'],
      ['西区', '西区排球队的队长叫小岚。'],
      ['东区教练', '东区排球队现在由陈教练带队训练。']
    ],
    question: '东区排球队的队长是谁？', answer: '阿文。',
    positive: ['东区打排球的那队，队长叫啥来着？', '谁在当东区排球队队长呀？'],
    different: [['西区排球队的队长是谁？', [1]], ['东区排球队的教练是谁？', [2]]]
  }
];

const path = 'assistant/feedback';
const sorted = arr => [...arr].sort((a, b) => a - b);
async function main() {
  const baseline = await client();
  const corrected = await client();
  try {
    await baseline.register();
    await corrected.register();
    for (const user of [baseline, corrected]) {
      user.ids = [];
      for (const test of cases) {
        const ids = [];
        for (const [title, content] of test.notes) {
          ids.push((await user.api('memories', 'POST', {title, content}, 201)).id);
        }
        user.ids.push(ids);
      }
      await user.ready(user.ids.flat());
    }
    const corrections = [];
    for (const [i, test] of cases.entries()) {
      const {question, answer, selected = [0]} = test;
      const ids = corrected.ids[i];
      const sourceIds = selected.map(n => ids[n]);
      const rejectedIds = ids.filter(id => !sourceIds.includes(id));
      const saved = await corrected.api(path, 'POST', {question, kind: 'correction', answer, sourceIds, rejectedIds});
      assert.deepEqual(sorted(saved.sources.map(s => s.id)), sorted(sourceIds));
      corrections.push(saved);
    }

    const runs = [];
    for (const [i, test] of cases.entries()) {
      const {question, positive, different, selected = [0]} = test;
      const prompts = [
        ['exact', question, selected],
        ...positive.map(q => ['paraphrase', q, selected]),
        ...different.map(([q, refs]) => ['different', q, refs])
      ];
      for (const [kind, q, refs] of prompts) {
        const language = /\p{Script=Han}/u.test(q) ? 'zh' : 'en';
        const row = {kind, language, question: q};
        // Alternate first speaker for a fairer comparison of warm model requests.
        for (const user of runs.length % 2 ? [baseline, corrected] : [corrected, baseline]) {
          const start = performance.now();
          const response = await user.ask(q, language);
          const ms = Math.round(performance.now() - start);
          const labels = response.findings.map(f => f.source.title);
          const ids = response.findings.map(f => f.source.id);
          const goal = refs.map(n => user.ids[i][n]);
          assert.ok(ids.every(id => user.ids.flat().includes(id)), 'Cross-account source');
          const fromFeedback = response.correction?.id;
          const result = {
            labels, ms, sourcesCorrect: JSON.stringify(sorted(ids)) === JSON.stringify(sorted(goal)),
            usedCorrection: fromFeedback != null,
            correctionCorrect: fromFeedback === corrections[i].id && response.correction.answer === test.answer
          };
          row[user === baseline ? 'baseline' : 'corrected'] = result;
          if (user === baseline) assert.equal(result.usedCorrection, false, 'Cross-account correction');
        }
        runs.push(row);
        console.log(kind, q, JSON.stringify(row.corrected));
      }
    }
    const summary = {};
    for (const kind of ['exact', 'paraphrase', 'different']) {
      const set = runs.filter(r => r.kind === kind);
      summary[kind] = {
        questions: set.length, baselineExactSources: set.filter(r => r.baseline.sourcesCorrect).length,
        correctedExactSources: set.filter(r => r.corrected.sourcesCorrect).length,
        correctionUses: set.filter(r => r.corrected.usedCorrection).length,
        expectedCorrectionUses: set.filter(r => r.corrected.correctionCorrect && r.kind !== 'different').length
      };
    }
    for (const key of ['baseline', 'corrected']) {
      const times = runs.map(r => r[key].ms).sort((a, b) => a - b);
      const half = Math.floor(times.length / 2);
      summary[key] = {
        medianMs: (times[half] + times[Math.floor((times.length - 1) / 2)]) / 2,
        p95Ms: times[Math.ceil(times.length * 0.95) - 1],
        exactSources: runs.filter(r => r[key].sourcesCorrect).length
      };
    }
    console.log(JSON.stringify(summary, null, 2));
    if (process.env.TRIAL_OUTPUT) writeFileSync(process.env.TRIAL_OUTPUT, JSON.stringify({summary, runs}, null, 2));
    assert.equal(summary.exact.expectedCorrectionUses, cases.length, 'All exact corrections must apply');
    assert.equal(summary.different.correctionUses, 0, 'A correction crossed intent boundaries');
    assert.ok(runs.every(r => !r.corrected.usedCorrection || r.corrected.correctionCorrect), 'Incorrect correction selected');
    assert.ok(summary.paraphrase.expectedCorrectionUses > 0, 'No semantic reuse observed');
    assert.ok(runs.every(r => !r.baseline.sourcesCorrect || r.corrected.sourcesCorrect),
      'A previously correct source set changed. Inspect the paired results and repeat before drawing conclusions.');
  } finally {
    await baseline.http.dispose();
    await corrected.http.dispose();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
