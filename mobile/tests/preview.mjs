// Run only against the disposable, already registered HTTPS preview account.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '../src/api.ts';

const { MEMORA_TEST_URL: url, MEMORA_TEST_USER: user,
  MEMORA_TEST_PASSWORD: password, MEMORA_TEST_CODE: code } = process.env;
assert.ok(url && user && password && code, 'Missing disposable preview settings');
assert.ok(process.env.NODE_EXTRA_CA_CERTS && !process.env.NODE_TLS_REJECT_UNAUTHORIZED, 'Use a verified test CA');
const client = new Client(url);
assert.ok(client.origin.endsWith(':18443'), 'Only the isolated preview is supported');

// Node fetch has no native cookie jar. Mirror the two secure cookies for this one origin.
const cookies = new Map();
const transport = globalThis.fetch;
globalThis.fetch = async (target, options) => {
  assert.equal(new URL(target).origin, client.origin);
  assert.equal(options.credentials, 'include');
  const headers = new Headers(options.headers);
  headers.set('Cookie', [...cookies.values()].join('; '));
  const res = await transport(target, {...options, headers, redirect: 'error'});
  for (const value of res.headers.getSetCookie()) {
    const [pair] = value.split(';');
    const [name] = pair.split('=');
    if (!['JSESSIONID', '__Host-MemoraPhone'].includes(name)) continue;
    if (!/;\s*Secure/i.test(value) || !/;\s*HttpOnly/i.test(value)) throw Error('Cookie policy mismatch');
    cookies.set(name, pair);
  }
  return res;
};

await assert.rejects(client.session(), err => err.status === 401);
await client.pair(code);
assert.ok(cookies.has('__Host-MemoraPhone') && cookies.has('JSESSIONID'));
await client.login(user, password);
let note, photo;
try {
  await Promise.all([client.profile(), client.usage(), client.preference()]);
  const title = 'Mobile ' + randomUUID();
  note = await client.save(title, '来自手机', 'zh');
  assert.equal((await client.browse(title,'text')).notes[0]?.id, note.id);
  await client.favorite(note.id, true);
  assert.equal((await client.browse(title,'favorites')).notes[0]?.id, note.id);
  const edited = 'The camping lantern is in the shed.';
  await client.save('Lantern', edited, 'en', note.id);
  assert.equal((await client.note(note.id)).content, edited);
  console.log('PASS mobile HTTPS pairing, session rotation, profile, bilingual write, search, favorite, update');
  if (process.env.MEMORA_SKIP_AI !== '1') {
    const end = Date.now() + 90000;
    const status = client.origin + '/api/v1/assistant/readiness/' + note.id;
    for (;;) {
      const readiness = await fetch(status, {credentials:'include'});
      assert.equal(readiness.status, 200);
      if ((await readiness.json()).status === 'ready') break;
      if (Date.now() > end) throw Error('Index timeout');
      await delay(750);
    }
    const reply = await client.ask('Where did I leave the camping lantern?', 'auto', false);
    assert.equal(reply.status, 'answered');
    assert.deepEqual(reply.findings.map(f => f.source.id), [note.id]);
    console.log('PASS mobile local assistant with exact citation');
  }

  const bytes = await readFile(new URL('../assets/icon.png', import.meta.url));
  // Node represents file uploads as Blob. The native transport uses a URI descriptor.
  photo = await client.save('Logo', '', 'en', undefined, new Blob([bytes], {type:'image/png'}));
  assert.ok(photo.hasImage);
  const original = await fetch(client.original(photo.id), {credentials:'include'});
  assert.equal(original.status, 200);
  assert.ok(Buffer.from(await original.arrayBuffer()).equals(bytes), 'Original photo changed');
  console.log('PASS mobile multipart photo and authenticated byte-for-byte original');
} finally {
  if (photo) await client.remove(photo.id);
  if (note) {
    await client.remove(note.id);
    await assert.rejects(client.note(note.id), err => err.status === 404);
  }
  await client.logout();
  assert.equal((await client.session()).username, null);
  console.log('PASS mobile remove and logout');
}
