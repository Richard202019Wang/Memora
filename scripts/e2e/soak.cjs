// Phase 9. Follow docs/soak.md. Run with SOAK_SECONDS=180 node scripts/e2e/soak.cjs.
'use strict';
const assert = require('node:assert/strict');
const {writeFileSync} = require('node:fs');
const {setTimeout: delay} = require('node:timers/promises');
const {request} = require('playwright-core');
const {client, origin} = require('./support.cjs');

const seconds = Number(process.env.SOAK_SECONDS ?? 180);
assert.ok(Number.isInteger(seconds) && seconds >= 180 && seconds <= 300, 'SOAK_SECONDS must be 180 to 300');
assert.equal(origin, 'http://127.0.0.1:18150', 'Use the disposable local preview');
const owners = ['Clover', '青竹', 'Saffron'];
const questions = [
  ['Where did I leave the camping lantern?', [0]],
  ['周末的舞蹈课在哪个房间？', [1]],
  ['Which drawer holds the blueprints and which one holds the stamps?', [2, 3]],
  ['What colour is my borrowed canoe?', [4]],
  ['谁负责给花园浇水？', [5]],
  ['What day does the pottery kiln arrive?', [6]],
  ['我的露营灯放在哪儿来着？', [0]]
];
const marker = (n, revision) => owners[n] + '-revision-' + revision + '-end';
function drafts(n) {
  return [
    ['Lantern', 'The camping lantern is in the ' + ['garage', 'attic', 'shed'][n] + '.'],
    ['舞蹈课', '周末的舞蹈课在' + (302 + n) + '号房间。'],
    ['Blueprint storage', 'I put the blueprints in drawer ' + (14 + n) + '.'],
    ['Stamp storage', 'I keep my stamps in drawer ' + (27 + n) + '.'],
    ['Borrowed equipment', 'The canoe I borrowed is ' + ['red', 'yellow', 'green'][n] + '.'],
    ['花园', '负责给花园浇水的人是' + ['小宇', '阿敏', '小峰'][n] + '。'],
    ['Kiln delivery', 'The pottery kiln arrives on ' + ['Monday', 'Friday', 'Saturday'][n] + '.'],
    ['Inventory log', marker(n, 0)]
  ].map(([title, content]) => ({title, content}));
}

// Only the reservation is serialized. A slow model response can overlap ordinary reads.
const starts = [];
let tail = Promise.resolve();
function reserve() {
  tail = tail.then(async () => {
    const earliest = (starts.at(-1) ?? -Infinity) + 160;
    while (performance.now() < earliest) await delay(Math.max(1, earliest - performance.now()));
    starts.push(performance.now());
  });
  return tail;
}

const accounts = [];
const contexts = [];
const collection = [];
const assistant = [];
let start, end, stopped = false;
const fields = ({id, title, content}) => ({id, title, content});
const byId = (a, b) => a.id - b.id;
const search = q => 'memories/browse?q=' + encodeURIComponent(q);
const round = x => Math.round(10 * x) / 10;

async function setup() {
  // support.cjs uses fetch for Mailpit and Playwright for the preview.
  // The measured loop reserves its own slots before starting each stopwatch.
  let preparing = true;
  const paced = fn => async (...args) => {
    if (preparing) await reserve();
    return fn(...args);
  };
  const mailFetch = global.fetch;
  global.fetch = paced(mailFetch);
  try {
    for (const n of owners.keys()) {
      const http = await request.newContext();
      contexts.push(http);
      const user = await client({fetch: paced(http.fetch.bind(http))});
      await user.register();
      const notes = [];
      for (const draft of drafts(n)) {
        const saved = await user.api('memories', 'POST', draft, 201);
        notes.push({id: saved.id, ...draft});
        assert.deepEqual(fields(saved), notes.at(-1));
      }
      accounts.push({user, notes});
    }
    assert.equal(new Set(accounts.flatMap(a => a.notes.map(note => note.id))).size, 24);
    for (const {user, notes} of accounts) await user.ready(notes.map(note => note.id));
  } finally {
    preparing = false;
    global.fetch = mailFetch;
  }
}

function checkPage(page, expected) {
  assert.equal(page.more, false);
  assert.deepEqual(page.notes.map(fields).sort(byId), [...expected].sort(byId));
}

// Each account has a single collection writer. Stagger edits across notebooks.
// Each cycle includes a read of the new value and a search for the previous value.
async function notebook(n) {
  const {user, notes} = accounts[n];
  const other = accounts[(n + 1) % accounts.length];
  const log = notes.at(-1);
  const cycles = Math.floor(seconds / 12);
  const slot = seconds * 1000 / (cycles * 10);
  for (let i = 0; i < cycles; i++) {
    const before = log.content;
    const next = marker(n, i + 1);
    const stable = notes[i % 7];
    const steps = [
      ['browse', 'memories/browse', page => checkPage(page, notes)],
      ['search', search(stable.title), page => checkPage(page, [stable])],
      ['foreignSearch', search(owners[(n + 1) % accounts.length]), page => checkPage(page, [])],
      ['foreignRead', 'memories/' + other.notes[i % 8].id, () => {}, undefined, 404],
      ['detail', 'memories/' + stable.id, note => assert.deepEqual(fields(note), stable)],
      ['edit', 'memories/' + log.id, note => {
        log.content = next;
        assert.deepEqual(fields(note), log);
      }, {title: log.title, content: next}],
      ['currentSearch', search(next), page => checkPage(page, [log])],
      ['staleSearch', search(before), page => checkPage(page, [])],
      ['readEdit', 'memories/' + log.id, note => assert.deepEqual(fields(note), log)],
      ['browseEdit', 'memories/browse?type=text', page => checkPage(page, notes)]
    ];
    // Move only the independent reads so edits always precede freshness checks.
    steps.push(...steps.splice(0, 2 * n));
    for (const [j, [action, path, check, data, status = 200]] of steps.entries()) {
      await delay(Math.max(0, start + (i * 10 + j) * slot - performance.now()));
      if (stopped || performance.now() >= end) return;
      await reserve();
      const t = performance.now();
      if (stopped || t >= end) return;
      try {
        const result = await user.api(path, data ? 'PUT' : 'GET', data, status);
        const finish = performance.now();
        check(result);
        collection.push({action, account: n, t, finish});
      } catch (error) {
        error.location = {action, account: n, cycle: i + 1};
        throw error;
      }
    }
  }
}

// One non-streaming question at a time. Do not retry or silently skip indexing replies.
async function ask() {
  for (let i = 0; i < Math.floor(seconds / 15); i++) {
    await delay(Math.max(0, start + 1000 + i * 15000 - performance.now()));
    if (stopped || performance.now() >= end) return;
    const n = i % accounts.length;
    const {user, notes} = accounts[n];
    const [question, selected] = questions[Math.floor(i / accounts.length)];
    const expected = selected.map(k => notes[k].id).sort((a,b) => a-b);
    const language = /\p{Script=Han}/u.test(question) ? 'zh' : 'en';
    await reserve();
    const t = performance.now();
    if (stopped || t >= end) return;
    const row = {account: n, question, expected, t};
    assistant.push(row);
    let response;
    try {
      response = await user.api('assistant', 'POST', {question, language});
    } catch (error) {
      row.status = 'requestError';
      row.httpStatus = Number.isInteger(error.actual) ? error.actual : undefined;
      continue;
    } finally {
      row.finish = performance.now();
    }
    row.status = response.status;
    row.received = response.findings.map(f => f.source.id).sort((a,b) => a-b);
    if (!row.received.every(id => notes.some(note => note.id === id)) || response.correction) {
      throw Object.assign(new Error(), {location: {action: 'assistantIsolation', account: n}});
    }
    if (['answered', 'insufficient'].includes(row.status)) {
      row.exact = row.status === 'answered' && JSON.stringify(row.received) === JSON.stringify(expected);
    }
  }
}

function distribution(rows) {
  const times = rows.map(r => r.finish - r.t).sort((a,b) => a-b);
  const at = p => times.length ? round(times[Math.ceil(times.length*p)-1]) : null;
  return {count: times.length, p50Ms: at(.50), p95Ms: at(.95), maxMs: at(1)};
}

function report(failure) {
  let first = 0, peak = 0;
  for (const [i, stamp] of starts.entries()) {
    while (stamp - starts[first] >= 1000) first++;
    peak = Math.max(peak, i - first + 1);
  }
  const byAction = {};
  for (const action of new Set(collection.map(r => r.action))) {
    byAction[action] = distribution(collection.filter(r => r.action === action));
  }
  const overlaps = (t, finish) => collection.filter(r => t < r.finish && finish > r.t).length;
  const expectedChecks = Math.floor(seconds / 12) * 30;
  const plannedQuestions = Math.floor(seconds / 15);
  const unavailable = assistant.filter(q => q.exact === undefined).length;
  const mismatches = assistant.filter(q => q.exact === false).length;
  const incomplete = collection.length !== expectedChecks || assistant.length !== plannedQuestions;
  const status = failure || peak > 8 || incomplete ? 'failed'
    : unavailable || mismatches ? 'review' : 'passed';
  return {
    status, failure, seconds, peakStartsPerSecond: peak, accounts: accounts.length,
    elapsedMs: start === undefined ? null : round(performance.now() - start),
    collection: {expectedChecks, ...distribution(collection), byAction},
    assistant: {
      plannedQuestions, ...distribution(assistant), unavailable, mismatches,
      exact: assistant.filter(q => q.exact).length,
      rows: assistant.map(({t, finish, ...rest}) => ({
        ...rest, startMs: round(t - start), elapsedMs: round(finish - t), concurrentReadsAndWrites: overlaps(t, finish)
      }))
    }
  };
}

async function main() {
  let failure;
  try {
    await setup();
    start = performance.now();
    end = start + seconds * 1000;
    const tasks = [...accounts.map((_, n) => notebook(n)), ask()];
    try {
      await Promise.all(tasks);
    } catch (error) {
      stopped = true;
      await Promise.allSettled(tasks);
      throw error;
    }
    await delay(Math.max(0, end - performance.now()));
  } catch (error) {
    stopped = true;
    // Keep credentials and unexpected response bodies out of reports.
    failure = {phase: start === undefined ? 'setup' : 'mixed', type: error.name, ...error.location,
      check: error.operator, status: Number.isInteger(error.actual) ? error.actual : undefined};
  } finally {
    await Promise.allSettled(contexts.map(http => http.dispose()));
  }
  const summary = report(failure);
  const output = JSON.stringify(summary, null, 2) + '\n';
  process.stdout.write(output);
  if (process.env.SOAK_OUTPUT) writeFileSync(process.env.SOAK_OUTPUT, output, {flag: 'wx'});
  if (summary.status === 'failed') process.exitCode = 1;
  if (summary.status === 'review') process.exitCode = 2;
}

main().catch(error => { console.error(error.name, error.code); process.exitCode = 1; });
