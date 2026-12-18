import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openRednote, scanSaved } from '../providers/rednote.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const account = hash('test profile');
const id = 'a'.repeat(24);
const url = 'https://www.rednote.com/explore/' + id;
const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

async function fixture(t, count = 1) {
  const root = await mkdtemp(join(tmpdir(), 'memora-rednote-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, 'notes', id);
  await mkdir(path, { recursive: true });
  const images = Array.from({ length: count }, (_, i) => ({
    name: 'photo-' + String(i + 1).padStart(2, '0') + '.png', index: i + 1,
    width: 1, height: 1, bytes: bytes.length, hash: hash(bytes)
  }));
  const record = {
    id, link: url, title: 'Sample', body: '笔记', author: 'Writer',
    complete: true, expectedImages: count, images, type: count ? 'photo' : 'video'
  };
  const catalog = { expected: 2, rows: [{ id, link: url }] };
  const saveCatalog = () => writeFile(join(root, 'catalog.json'), JSON.stringify(catalog));
  const save = () => writeFile(join(path, 'note.json'), JSON.stringify(record));
  await Promise.all([saveCatalog(), save(), writeFile(join(root, 'account.json'), JSON.stringify({ key: account })),
    ...images.map(img => writeFile(join(path, img.name), bytes))]);
  return { root, path, record, catalog, saveCatalog, save, open: signal => openRednote({ snapshotDir: root, signal }) };
}

test('snapshot ingestion retains the counter gap, text and every gallery position', async t => {
  const f = await fixture(t, 18);
  const source = await f.open();
  assert.equal(source.account, account);
  assert.deepEqual(await source.list(), { items: [{ id }], expected: 2, complete: false });
  const item = await source.read({ id });
  assert.deepEqual(item, {
    id, title: 'Sample', body: '笔记', author: 'Writer', kind: 'post', url,
    images: Array(18).fill({ type: 'image/png', bytes })
  });
  await source.close();
});

test('video ingestion uses metadata only and handles empty descriptions', async t => {
  const f = await fixture(t, 0);
  f.record.body = '';
  f.catalog.expected = 1;
  await Promise.all([f.save(), f.saveCatalog()]);
  const source = await f.open();
  assert.equal((await source.list()).complete, true);
  assert.deepEqual(await source.read({ id }), { id, title: 'Sample', body: '', author: 'Writer', kind: 'video', url, images: [] });
});

test('reject duplicate IDs, offsite, credentialed, signed and misbound links before listing', async t => {
  const f = await fixture(t);
  for (const link of [
    'https://www.rednote.com.invalid/explore/' + id, 'https://user:password@www.rednote.com/explore/' + id,
    url + '?xsec_token=private', url + 'b'
  ]) {
    f.catalog.rows = [{ id, link }];
    await f.saveCatalog();
    await assert.rejects(f.open(), { code: 'incomplete', message: 'incomplete' });
  }
  f.catalog.rows = [{ id, link: url }, { id, link: url }];
  await f.saveCatalog();
  await assert.rejects(f.open(), { code: 'incomplete' });
});

test('reject a partial record, impossible dimensions, missing slots and modified image bytes', async t => {
  const f = await fixture(t);
  const source = await f.open();
  for (const bad of [{ complete: false }, { id: 'b'.repeat(24) }, { expectedImages: 2 },
    { images: [{ ...f.record.images[0], width: 24_000_001 }] }, { images: [{ ...f.record.images[0], name: '../photo-01.png' }] }]) {
    await writeFile(join(f.path, 'note.json'), JSON.stringify({ ...f.record, ...bad }));
    await assert.rejects(source.read({ id }), { code: 'incomplete' });
  }
  await f.save();
  await writeFile(join(f.path, 'photo-01.png'), Buffer.alloc(bytes.length));
  await assert.rejects(source.read({ id }), { code: 'incomplete' });
  f.record.images[0].hash = hash(Buffer.alloc(bytes.length));
  await f.save();
  await assert.rejects(source.read({ id }), { code: 'incomplete' });
});

test('refuse symlinks, unknown IDs and path leaks', async t => {
  const f = await fixture(t);
  const source = await f.open();
  await assert.rejects(source.read({ id: '..' }), { code: 'incomplete' });
  const selected = join(f.path, 'photo-01.png');
  await rm(selected);
  await assert.rejects(source.read({ id }), { code: 'unavailable', message: 'unavailable' });
  await symlink(join(f.root, 'catalog.json'), selected);
  await assert.rejects(source.read({ id }), { code: 'incomplete' });
});

test('cancellation ends the provider with a redacted error', async t => {
  const f = await fixture(t);
  const controller = new AbortController();
  const source = await f.open(controller.signal);
  controller.abort(new Error('sensitive'));
  await assert.rejects(source.read({ id }), { code: 'cancelled', message: 'cancelled' });
});

const rows = Array.from({ length: 100 }, (_, index) => ({ id: String(index), index }));
const known = new Set(rows.slice(25).map(r => r.id));

test('incremental reader spans virtual pages, captures more than 20 saves without a counter delta', async () => {
  let start = 0;
  const result = await scanSaved({ known, full: false },
    async () => ({ expected: 100, rows: rows.slice(start, start + 20) }), async () => { start += 15; });
  assert.equal(result.complete, true);
  assert.equal(result.cards.size, 50);
  assert.deepEqual([...result.cards.values()].filter(r => !known.has(r.id)), rows.slice(0, 25));
});

test('full scans ignore overlap, expose stalled inventories and keep every available ID', async () => {
  let start = 0;
  const result = await scanSaved({ known, full: true },
    async () => ({ expected: 120, rows: rows.slice(start, start + 20), bottom: start >= 80 }),
    async () => { start = Math.min(80, start + 20); });
  assert.equal(result.complete, false);
  assert.equal(result.expected, 120);
  assert.deepEqual([...result.cards.values()], rows);
});

test('do not accept gaps, reordered IDs or a changed total as a stable scan', async () => {
  const first = { expected: 100, rows: rows.slice(0, 20) };
  for (const next of [{ expected: 101, rows: [] }, { expected: 100, rows: rows.slice(22) },
    { expected: 100, rows: [{ id: '1', index: 20 }] }]) {
    const pages = [first, next];
    await assert.rejects(scanSaved({ known, full: true }, async () => pages.shift(), async () => {}), { code: 'incomplete' });
  }
});

test('offline Chrome visits only the owner shelf, saves galleries and pauses at account and site checks',
  { skip: process.env.MEMORA_TEST_CHROME !== '1', timeout: 90_000 }, async t => {
    const { chromium } = await import('playwright-core');
    const launch = chromium.launchPersistentContext.bind(chromium);
    const profileDir = await mkdtemp(join(tmpdir(), 'memora-chrome-'));
    t.after(() => rm(profileDir, { recursive: true, force: true }));
    const profile = '/user/profile/' + 'b'.repeat(24);
    const post = '/explore/' + id;
    const html = {
      '/explore': '<a href="' + profile + '">我</a>',
      [profile]: `
        <a class="active router-link-exact-active link-wrapper" href="${profile}">我</a>
        <button class="reds-tab-item sub-tab-list" onclick="this.classList.add('active')">收藏</button>
        <div class="user-page">
          <div style="position:absolute;left:-2000px">
            <button class="reds-tab-item active">Notes (48)</button>
            <div class="feeds-container"><section class="note-item" data-index="0">
              <a class="cover" href="/explore/wrong">Other feed</a>
            </section></div>
          </div>
          <button class="reds-tab-item" onclick="this.classList.add('active')">笔记 (1)</button>
          <div class="feeds-container"><section class="note-item" data-index="0">
            <a class="cover" href="${post}?xsec_token=transient">Sample</a>
          </section></div>
        </div>`,
      [post]: `
        <div id="noteContainer">
          <div class="note-content">
            <div id="detail-title">Sample</div><div id="detail-desc">A post about 安全验证</div>
          </div>
          <div class="fraction">1 / 2</div>
          <div class="swiper-slide"><img src="/a.png"></div>
          <div class="swiper-slide"><img src="/b.png"></div>
        </div>`
    };
    let browser;
    let mode = 'ok';
    t.mock.method(chromium, 'launchPersistentContext', async (...args) => {
      browser = await launch(...args);
      await browser.setOffline(true);
      await browser.route('**/*', route => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('.png')) return route.fulfill({ contentType: 'image/png', body: bytes });
        if (!html[path]) return route.abort();
        const options = {
          ok: html[path], login: '<div class="login-modal">Please log in</div>',
          verification: '<div class="captcha">请完成安全验证</div>'
        };
        if (mode === 'limit') return route.fulfill({ status: 429 });
        return route.fulfill({ contentType: 'text/html; charset=utf-8', body: options[mode] });
      });
      return browser;
    });
    const start = () => openRednote({ profileDir, interactive: false });
    const source = await start();
    try {
      assert.equal(source.account, hash('https://www.xiaohongshu.com' + profile));
      assert.deepEqual(await source.list(), { items: [{ id }], expected: 1, complete: true });
      const data = await source.read({ id });
      assert.equal(data.images.length, 2);
      assert.equal(data.url, 'https://www.xiaohongshu.com' + post);
      await browser.pages()[0].locator('.link-wrapper').evaluate(el => { el.href = '/user/profile/other'; });
      await assert.rejects(source.list(), { code: 'wrong-account' });
    } finally {
      await source.close();
    }
    for (mode of ['login', 'verification', 'limit']) {
      await assert.rejects(start(), { code: mode });
      assert.equal(browser.pages().length, 0);
    }
  });
