import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, symlink, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openBookmarks } from '../providers/bookmarks.mjs';
import { synchronize } from '../runner.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');
const start = '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<DL><p>';

async function fixture(t, html) {
  const root = await mkdtemp(join(tmpdir(), 'memora-bookmarks-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const file = join(root, 'bookmarks.html');
  await writeFile(file, html);
  return file;
}

test('nested Chrome and Safari exports retain decoded titles, normalized links and stable IDs', async t => {
  const url = 'https://example.test/docs?q=1&sort=new#intro';
  const id = sha(url);
  const chrome = await fixture(t, start + [
    '<DT><H3 ADD_DATE="123">Folder</H3><DL><p>',
    '<DT><A HREF="https://EXAMPLE.TEST:443/docs?q=1&amp;sort=new#intro" ICON="data:image/png,ignored">  A &amp; B  &#x4E2D; <b>文</b></A>',
    '<DT><A HREF="' + url + '">duplicate</A></DL><p></DL>'
  ].join('\n'));
  const safari = await fixture(t, '\ufeff<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<HTML><BODY><dl>' +
    '<dt><a href="' + url + '">Renamed</a></dt></dl></BODY></HTML>');
  const a = await openBookmarks({file: chrome});
  const b = await openBookmarks({file: safari});
  assert.equal(a.account, sha('bookmarks'));
  assert.deepEqual(await a.list({known: new Set([id]), full: false}), {items: [{id}], expected: 1, complete: true});
  assert.deepEqual(await b.list(), await a.list());
  assert.deepEqual(await a.read({id}), {
    id, title: 'A & B 中 文', url, body: url, author: '', kind: 'link', images: []
  });
  assert.equal((await b.read({id})).title, 'Renamed');
  await a.close();
  await b.close();
  await assert.rejects(a.read({id}), /Unknown bookmark/);
});

test('only public HTTPS links reach the runner and skipped links remain visible in coverage', async t => {
  const unsafe = [
    'http://example.test/', '/relative', '//example.test', 'javascript:alert(1)', 'data:text/html,raw',
    'file:///local/path', 'chrome://bookmarks', 'https://localhost/', 'https://printer.lan', 'https://server.internal',
    'https://127.0.0.1/', 'https://[::1]/', 'https://192.168.1.1:8080', 'https://user:secret@example.test',
    'https://example.test/?access_token=private', 'https://example.test/#token=private',
    'https://example.test/?%61pi_key=private', 'https://example.test/?X-Amz-Signature=private',
    'https://example.test/?accessToken=private',
    'https://example.test/' + 'x'.repeat(2049)
  ];
  const file = await fixture(t, start + unsafe.map(href => '<DT><A HREF="' + href + '">Private</A>').join('') +
    '<DT><A HREF="http://example.test/">duplicate</A><DT><A HREF="https://example.test/">   </A></DL>');
  const source = await openBookmarks({file});
  const id = sha('https://example.test/');
  assert.deepEqual(await source.list(), {items: [{id}], expected: unsafe.length + 1, complete: false});
  assert.equal((await source.read({id})).title, 'example.test');
});

test('ignores scripts, comments and templates, never fetches URLs, and truncates safely at 120 UTF-16 units', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected network call'); });
  const title = 'a'.repeat(119);
  const file = await fixture(t, start +
    '<script>throw new Error("script"); <a href="https://evil.test">Ignored</a></script>' +
    '<!-- <a href="https://evil.test">Ignored</a> --><template><a href="https://evil.test">Hidden</a></template>' +
    '<dt><a href="https://example.test/item">' + title + '🌅suffix</a></dl>');
  const source = await openBookmarks({file});
  const {items} = await source.list();
  assert.equal(items.length, 1);
  assert.equal((await source.read(items[0])).title, title);
  assert.equal(fetch.mock.callCount(), 0);
});

test('rejects invalid, oversized, symlinked and cancelled inputs without disclosing paths', async t => {
  const file = await fixture(t, '<!doctype html><dl><a href="https://example.test/">Not an export</a></dl>');
  const invalid = {message: 'Invalid or unavailable bookmarks export'};
  await assert.rejects(openBookmarks({file}), invalid);
  await writeFile(file, start + '<a href="https://example.test/">x</a>'.repeat(20_001) + '</dl>');
  await assert.rejects(openBookmarks({file}), invalid);
  await truncate(file, 10 * 1024 * 1024 + 1);
  await assert.rejects(openBookmarks({file}), invalid);
  await writeFile(file, start + '</dl>');
  await symlink(file, file + '.alias');
  await assert.rejects(openBookmarks({file: file + '.alias'}), invalid);
  const controller = new AbortController();
  const session = await openBookmarks({file, signal: controller.signal});
  controller.abort();
  await assert.rejects(session.list(), {name: 'AbortError'});
  await assert.rejects(openBookmarks({file, signal: controller.signal}), {name: 'AbortError'});
});

test('replaying an export skips known URLs and posts only the new bookmark', async t => {
  const file = await fixture(t, start + '<a href="https://example.test/old">Old</a><a href="https://example.test/new">New</a></dl>');
  const sent = [];
  const request = async (path, data) => {
    if (path === 'poll') return {run: 'sample', full: true};
    if (path === 'known') return [sha('https://example.test/old')];
    if (path === 'item') {
      sent.push(JSON.parse(await data.get('item').text()));
      return {created: true};
    }
    assert.equal(path, 'finish');
    assert.equal(data.expected, 2);
  };
  const result = await synchronize({request, open: openBookmarks, options: {file}});
  assert.deepEqual(result, {status: 'complete', created: 1, images: 0, skipped: 1, failed: 0, scanned: 2});
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, 'https://example.test/new');
});
