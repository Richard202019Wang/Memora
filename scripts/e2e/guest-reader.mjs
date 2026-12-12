// Offline by default. --live uses the synthetic demo corpus and an already running local model.
import { samples } from '../../web/showcase/notebook.ts';
import { read } from '../../web/showcase/reader.ts';
import cases from './guest-reader.json' with { type: 'json' };

const live = process.argv.includes('--live');
let exact = 0,
  matched = 0,
  required = 0,
  extras = 0;
const times = [];
for (const { question, expected, recorded, ms } of cases) {
  const zh = /\p{Script=Han}/u.test(question);
  const notes = samples((en, cn) => (zh ? cn : en));
  const start = performance.now();
  const actual = live ? (await read({ question, notes }, AbortSignal.timeout(30000))).ids : recorded;
  times.push(live ? Math.round(performance.now() - start) : ms);
  const hits = expected.filter((id) => actual.includes(id)).length;
  matched += hits;
  required += expected.length;
  extras += actual.length - hits;
  if (hits === expected.length && actual.length === hits) exact++;
  else console.log({ question, expected, actual });
}
times.sort((a, b) => a - b);
console.log({
  mode: live ? 'local' : 'recorded',
  cases: cases.length,
  exact,
  matched,
  required,
  extras,
  medianMs: (times[5] + times[6]) / 2,
  maximumMs: times.at(-1),
});
if (!live && (exact !== 9 || matched !== 12 || required !== 13 || extras !== 2))
  throw Error('Unexpected recorded results');
