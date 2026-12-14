import cases from '../../docs/evaluation/reader-results.json' with { type: 'json' };

export const readers = { '4b': 'Qwen3 4B', '8b': 'Qwen3 8B', nli: '4B + NLI' } as const;
export type Reader = keyof typeof readers;
export const models = Object.keys(readers) as Reader[];
export const records = cases;
type Row = (typeof cases)[number];

export function summary(rows: Row[], model: Reader) {
  if (!rows.length) throw Error('Empty reader sample');
  let exact = 0,
    hits = 0,
    required = 0,
    absent = 0,
    unsupported = 0,
    multi = 0,
    completeMulti = 0,
    extra = 0;
  const times = [];
  for (const row of rows) {
    const { ids, ms } = row[model];
    times.push(ms);
    const right = ids.filter((id) => row.expected.includes(id)).length;
    const match = right === ids.length && right === row.expected.length;
    hits += right;
    required += row.expected.length;
    extra += ids.length - right;
    if (match) exact++;
    if (row.expected.length === 0) {
      absent++;
      if (ids.length) unsupported++;
    }
    if (row.expected.length > 1) {
      multi++;
      if (match) completeMulti++;
    }
  }
  times.sort((a, b) => a - b);
  const n = times.length;
  const median = (times[Math.floor((n - 1) / 2)] + times[Math.floor(n / 2)]) / 2;
  return {
    n,
    exact,
    hits,
    required,
    absent,
    unsupported,
    multi,
    completeMulti,
    extra,
    p50: Math.round(median),
    p95: Math.round(times[Math.ceil(0.95 * n) - 1]),
  };
}
