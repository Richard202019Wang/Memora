import { test } from 'node:test';
import assert from 'node:assert/strict';
import { records, summary, models } from '../showcase/metrics.ts';

test('public result rows contain only local source numbers, language and timings', () => {
  assert.equal(records.length, 162);
  records.forEach((row, i) => {
    assert.deepEqual(Object.keys(row).sort(), ['id', 'lang', 'size', 'expected', ...models].sort());
    assert.ok(row.lang === 'en' || row.lang === 'zh');
    assert.equal(row.id, i + 1);
    assert.ok(Number.isInteger(row.size) && row.size > 0 && row.size <= 8);
    for (const key of models) {
      assert.deepEqual(Object.keys(row[key]).sort(), ['ids', 'ms']);
      assert.ok(Number.isFinite(row[key].ms) && row[key].ms >= 0);
    }
    for (const ids of [row.expected, ...models.map((m) => row[m].ids)]) {
      assert.ok(ids.every((id) => Number.isInteger(id) && id >= 1 && id <= row.size));
      assert.equal(new Set(ids).size, ids.length);
    }
    assert.ok(row.nli.ids.every((id) => row['4b'].ids.includes(id)));
  });
});
test('recompute the comparison and check the entailment verification tradeoff', () => {
  const results = models.map((m) => summary(records, m));
  for (const r of results) assert.deepEqual([r.n, r.required, r.multi, r.absent], [162, 200, 72, 45]);
  assert.deepEqual(
    results.map((r) => [r.exact, r.hits, r.completeMulti, r.unsupported, r.extra, r.p50, r.p95]),
    [
      [149, 192, 62, 2, 6, 1075, 1824],
      [145, 195, 64, 4, 17, 2161, 3802],
      [118, 148, 45, 2, 3, 1655, 3204],
    ],
  );
  for (const [lang, exact] of [
    ['en', [77, 73, 55]],
    ['zh', [72, 72, 63]],
  ] as const) {
    const group = records.filter((r) => r.lang === lang);
    assert.equal(group.length, 81);
    assert.deepEqual(
      models.map((m) => summary(group, m).exact),
      exact,
    );
  }
});
