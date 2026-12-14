// Six simultaneous requests. Only touches fresh synthetic accounts on a disposable loopback server.
'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { client, origin, base } = require('./support.cjs');
assert.equal(origin, 'http://127.0.0.1:18150');

async function batch(n, task) {
  let next = 0;
  const out = [];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (;;) {
        const i = next++;
        if (i >= n) return;
        out[i] = await task(i);
      }
    }),
  );
  return out;
}

async function run() {
  const browser = await chromium.launch({ channel: 'chrome' });
  const users = [];
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 180 } });
    const originals = [];
    for (const word of ['Sun', 'Cloud', 'Star']) {
      await page.setContent('<h1>Sample ' + word + '</h1>');
      originals.push(await page.screenshot());
    }
    for (let i = 0; i < 2; i++) {
      const user = await client();
      await user.register();
      users.push({ ...user, headers: { 'X-CSRF-TOKEN': (await user.session()).csrfToken } });
    }
    const uploadTimes = [];
    const notes = await batch(24, async (i) => {
      const owner = users[i % 2],
        multipart = new FormData();
      multipart.set('title', 'Test ' + i);
      multipart.set('content', 'Three figures');
      multipart.set('language', 'en');
      multipart.set(
        'attachments',
        JSON.stringify(originals.map((_, file) => ({ file, kind: 'image', cover: file === 0 }))),
      );
      originals.forEach((image, j) =>
        multipart.append('files', new File([image], j + '.png', { type: 'image/png' })),
      );
      const start = performance.now();
      const response = await owner.http.post(base + 'memories', { headers: owner.headers, multipart });
      assert.equal(response.status(), 201);
      const note = await response.json();
      uploadTimes.push(performance.now() - start);
      assert.equal(note.attachments.length, 3);
      return note;
    });
    uploadTimes.sort((a, b) => a - b);
    console.log(
      'Save latency in ms, median',
      Math.round((uploadTimes[11] + uploadTimes[12]) / 2),
      'p95',
      Math.round(uploadTimes[22]),
    );
    await batch(72, async (i) => {
      const j = Math.floor(i / 3),
        k = i % 3;
      const note = notes[j],
        url = base + 'memories/' + note.id + '/attachments/' + note.attachments[k].id;
      const file = await users[j % 2].http.get(url);
      assert.equal(file.status(), 200);
      assert.deepEqual(await file.body(), originals[k]);
      assert.equal((await users[1 - (j % 2)].http.get(url)).status(), 404);
    });
    for (const user of users) {
      const storage = await user.api('profile/storage');
      assert.equal(
        storage.usedBytes,
        originals.reduce((sum, file) => sum + file.length, 0),
      );
    }
    const first = notes[0];
    const writes = await batch(6, async (i) => {
      const response = await users[0].http.put(
        base + 'memories/' + first.id + '?revision=' + first.editRevision,
        {
          headers: users[0].headers,
          data: { title: 'Edit ' + i, content: 'new version' },
        },
      );
      return response.status();
    });
    assert.deepEqual(writes.sort(), [200, 409, 409, 409, 409, 409]);
    await batch(24, (i) => users[i % 2].api('memories/' + notes[i].id, 'DELETE', undefined, 204));
    for (const user of users) assert.equal((await user.api('profile/storage')).usedBytes, 0);
    console.log(
      'PASS 72 originals, 72 foreign denials, per-account deduplication, 1/6 committed edits and full release',
    );
  } finally {
    for (const user of users) await user.http.dispose();
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
