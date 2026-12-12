// Two notebooks on a disposable preview. The timed loop uses only collection endpoints.
// Run from the repository root with the Playwright dependency described in README.md.
'use strict';
const assert = require('node:assert/strict');
const {setTimeout: delay} = require('node:timers/promises');
const {client, origin} = require('./support.cjs');
assert.equal(origin, 'http://127.0.0.1:18150');

const users = [];
const timings = {};
const requests = [];
const fields = ({id, title, content}) => ({id, title, content});
const byId = (a, b) => a.id - b.id;
const search = text => 'memories/browse?q=' + encodeURIComponent(text);

async function setup() {
  for (const owner of ['Juniper', '柳树']) {
    const user = await client();
    users.push({user, owner, notes: []});
    await user.register();
    await delay(1000);
  }
}

async function pair(action, operation) {
  // One request per account at a time. Both must finish before the next pair.
  await delay(1180);
  await Promise.all(users.map(async (account, index) => {
    const start = performance.now();
    requests.push(start);
    await operation(account, users[1 - index]);
    (timings[action] ??= []).push(performance.now() - start);
  }));
}

function browse() {
  return pair('collection', async ({user, notes}) => {
    const page = await user.api('memories/browse');
    assert.equal(page.more, false);
    assert.deepEqual(page.notes.map(fields).sort(byId), notes);
  });
}

async function main() {
  await setup();
  const start = performance.now();
  for (let n = 1; n <= 10; n++) {
    const marker = owner => owner + '-' + String(n).padStart(2, '0');
    const payload = (owner, state) => ({title: 'Notebook ' + n, content: marker(owner) + '-' + state});
    // Same title in both notebooks. Distinct content is required even after a concurrent edit.
    await pair('create', async ({owner, user, notes}) => {
      const draft = payload(owner, 'draft');
      const {id} = await user.api('memories', 'POST', draft, 201);
      notes.push({id, ...draft});
    });
    await browse();
    await pair('searchDraft', async ({user, notes}) => {
      const note = notes.at(-1);
      assert.deepEqual((await user.api(search(note.content))).notes.map(fields), [note]);
    });
    await pair('edit', async ({owner, user, notes}) => {
      const note = notes.at(-1);
      const edit = payload(owner, 'revised');
      const saved = await user.api('memories/' + note.id, 'PUT', edit);
      Object.assign(note, edit);
      assert.deepEqual(fields(saved), note);
    });
    await pair('staleSearch', async ({owner, user}) => {
      assert.deepEqual((await user.api(search(payload(owner, 'draft').content))).notes, []);
    });
    await pair('searchEdit', async ({user, notes}) => {
      const note = notes.at(-1);
      assert.deepEqual((await user.api(search(note.content))).notes.map(fields), [note]);
    });
    await pair('read', async ({user, notes}) => {
      const note = notes.at(-1);
      assert.deepEqual(fields(await user.api('memories/' + note.id)), note);
    });
    await pair('foreignSearch', async ({user}, other) => {
      assert.deepEqual((await user.api(search(other.owner))).notes, []);
    });
    await pair('foreignRead', ({user}, other) =>
      user.api('memories/' + other.notes.at(-1).id, 'GET', undefined, 404));
    await browse();
    console.log('Verified round', n);
  }
  const maxPerSecond = Math.max(...requests.map(t => requests.filter(s => t <= s && s < t + 1000).length));
  assert.ok(maxPerSecond <= 4);
  console.log({durationSeconds: (performance.now() - start) / 1000, total: requests.length, maxPerSecond});
  timings.all = Object.values(timings).flat();
  for (const [label, times] of Object.entries(timings)) {
    times.sort((a, b) => a - b);
    const at = p => times[Math.ceil(times.length * p) - 1].toFixed(1);
    console.log(label, {count: times.length, p50ms: at(.5), p95ms: at(.95), maxMs: at(1)});
  }
}

main().catch(e => {console.error(e); process.exitCode = 1;})
  .finally(() => Promise.all(users.map(({user}) => user.http.dispose())));
