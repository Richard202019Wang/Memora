import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { samples, filterNotes, fallback, prompts, maxNotes, maxQuestion } from '../showcase/notebook.ts';
import { buildChat, read, validate, parseResult } from '../showcase/reader.ts';
import { preview } from '../showcase/server.ts';

const en = (a: string) => a,
  zh = (_: string, b: string) => b;
const sample = { question: 'What is tomorrow?', notes: samples(en) };

test('every guided citation opens an existing source in either language, edits suppress presets', () => {
  for (const t of [en, zh]) {
    const notes = samples(t);
    assert.equal(new Set(notes.map((n) => n.id)).size, notes.length);
    for (const { ids, q } of prompts(t)) {
      assert.ok(ids.every((id) => notes.find((n) => n.id === id)));
      assert.deepEqual(fallback(notes, q, t, false).ids, ids);
      assert.equal(fallback(notes, q, t, true).kind, 'search');
      assert.deepEqual(fallback([], q, t, true).ids, []);
    }
  }
});
test('free text lookup returns multiple matches and can return none', () => {
  assert.deepEqual(
    filterNotes(samples(zh), '上野').map((n) => n.id),
    ['sushi', 'diary'],
  );
  assert.deepEqual(fallback(samples(en), 'UENO park', en, false).ids, ['sushi', 'diary']);
  assert.deepEqual(fallback(samples(en), 'ZZZZZ', en, false).ids, []);
});
test('reader input is bounded and contains only guest question and text', () => {
  assert.equal(validate(sample)?.notes.length, 13);
  for (const notes of [
    null,
    [],
    Array(maxNotes + 1).fill(sample.notes[0]),
    [sample.notes[0], sample.notes[0]],
    [{ id: 'note', body: ' ', title: 'x' }],
  ])
    assert.equal(validate({ ...sample, notes }), null);
  assert.equal(validate({ ...sample, question: 'x'.repeat(maxQuestion + 1) }), null);
  const chat = buildChat(sample);
  assert.equal(chat.model, 'qwen3:4b-instruct');
  assert.equal(JSON.parse(chat.messages[1].content).notebook.length, sample.notes.length);
  assert.equal(chat.messages[1].content.includes('webp'), false);
});
test('model output maps back to original IDs or fails closed', () => {
  const parse = (sources: unknown) =>
    parseResult(
      { done: true, done_reason: 'stop', message: { content: JSON.stringify({ sources }) } },
      sample,
    ).ids;
  assert.deepEqual(parse([3, 1, 3]), ['sushi', 'fuji']);
  assert.deepEqual(parse([]), []);
  for (const list of [['3'], [1, 0], [14], [1.5], {}, null]) assert.throws(() => parse(list));
  assert.throws(() => parseResult({ done: true, done_reason: 'length' }, sample));
});
test('oversized context exits before inference', async () => {
  const large = sample.notes.map((n) => ({ ...n, body: '一'.repeat(200) }));
  await assert.rejects(read({ ...sample, notes: large }, new AbortController().signal), RangeError);
});
async function serve(reader: typeof read) {
  const server = preview(true, reader);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const host = 'http://127.0.0.1:' + address.port;
  function send(cookie = '', origin = host, input = sample) {
    return fetch(host + '/guest/ask', {
      method: 'POST',
      headers: { origin, cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  }
  return { server, host, send };
}
test('loopback preview separates the guest service, checks the browser origin and enforces a budget', async (t) => {
  let calls = 0;
  const { host, send, server } = await serve(async () => {
    calls++;
    return { ids: ['sushi'] };
  });
  t.after(() => server.close());
  for (const path of ['/api/v1/session', '/api/v1/memories', '/actuator/prometheus', '/server.ts', '/.env'])
    assert.equal((await fetch(host + path)).status, 404);
  assert.equal((await send('', 'https://elsewhere.example')).status, 403);
  assert.equal((await send('', host, { ...sample, notes: [] })).status, 400);
  const res = await send();
  assert.equal(res.status, 200);
  const cookie = res.headers.get('set-cookie')!.split(';')[0];
  for (let i = 1; i < 10; i++) assert.equal((await send(cookie)).status, 200);
  assert.equal((await send(cookie)).status, 429);
  assert.equal(calls, 10);
  assert.equal((await send()).status, 200);
});
test('offline service returns an error without disclosing exceptions or spending a successful call', async (t) => {
  let down = true;
  const { server, send } = await serve(async () => {
    if (down) throw Error('private failure');
    return { ids: [] };
  });
  t.after(() => server.close());
  const failed = await send();
  assert.equal(failed.status, 503);
  assert.equal(await failed.text(), '');
  down = false;
  assert.equal((await (await send()).json()).remaining, 9);
});
