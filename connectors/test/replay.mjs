// Optional end-to-end check. The test process supplies a disposable pairing
// code on stdin. Only aggregate counters leave this process.
import { agent, synchronize } from '../runner.mjs';
import { openRednote } from '../providers/rednote.mjs';
import { readFileSync } from 'node:fs';

const port = Number(process.argv[2]);
const code = readFileSync(0,'utf8').trim();
const { token } = await agent(code, port)('exchange');
const result = await synchronize({
  request: agent(token, port), open: openRednote,
  options: {snapshotDir: process.env.MEMORA_REDNOTE_FIXTURE},
  onProgress({created}) { if (created % 25 === 0) console.log('Imported',created); }
});
console.log('Replay', JSON.stringify(result));
if (!result || result.failed || !['partial','complete'].includes(result.status)) process.exitCode = 1;
