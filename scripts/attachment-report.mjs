// Recompute recorded citation sets. No model, user account, or network access.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
function load(file) {
  return JSON.parse(readFileSync(new URL('../docs/evaluation/' + file + '.json', import.meta.url)));
}
function report(rows, mode) {
  const answered = rows.filter((row) => row[mode]);
  const r = {
    n: answered.length,
    exact: 0,
    required: 0,
    found: 0,
    extra: 0,
    multi: 0,
    complete: 0,
    absent: 0,
    unsupported: 0,
  };
  const ms = [];
  for (const row of answered) {
    const { ids, ms: elapsed } = row[mode];
    const expected = new Set(row.expected);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(Number.isFinite(elapsed) && elapsed >= 0);
    const valid = ids.filter((v) => expected.has(v)).length;
    const exact = valid === ids.length && valid === expected.size;
    r.exact += Number(exact);
    r.required += expected.size;
    r.found += valid;
    r.extra += ids.length - valid;
    if (expected.size > 1) {
      r.multi++;
      if (exact) r.complete++;
    }
    if (!expected.size) {
      r.absent++;
      if (ids.length) r.unsupported++;
    }
    ms.push(elapsed);
  }
  ms.sort((x, y) => x - y);
  const half = Math.floor(ms.length / 2);
  r.medianMs = Math.round((ms[half] + ms[Math.floor((ms.length - 1) / 2)]) / 2);
  r.p95Ms = Math.round(ms[Math.ceil(0.95 * ms.length) - 1]);
  return r;
}
const feedback = load('feedback-results'),
  before = load('media-results-v1'),
  revised = load('media-results-v2'),
  holdout = load('media-holdout');
assert.deepEqual(
  before.map(({ id, expected, lang }) => [id, expected, lang]),
  revised.map(({ id, expected, lang }) => [id, expected, lang]),
);
for (const row of feedback)
  row.union = { ids: [...new Set([...row.fast.ids, ...row.scan.ids])], ms: row.fast.ms + row.scan.ms };
const scores = {
  fast: report(feedback, 'fast'),
  final: report(feedback, 'final'),
  scan: report(feedback, 'scan'),
  union: report(feedback, 'union'),
  recheck: report(feedback, 'recheck'),
  before: report(before, 'fast'),
  revised: report(revised, 'fast'),
  holdout: report(holdout, 'fast'),
  pairedBefore: report(before, 'scan'),
  pairedAfter: report(revised, 'scan'),
};
console.table(scores);
assert.deepEqual(
  Object.values(scores).map((r) => [r.n, r.exact, r.found, r.extra]),
  [
    [20, 14, 22, 0],
    [20, 14, 22, 0],
    [20, 10, 23, 8],
    [20, 12, 27, 8],
    [4, 4, 0, 0],
    [10, 7, 6, 0],
    [10, 10, 11, 0],
    [6, 6, 9, 0],
    [3, 0, 3, 0],
    [3, 3, 6, 0],
  ],
);
