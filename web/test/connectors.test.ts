import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inventoryGap, sourceHref, sourceName, staleSync } from '../src/connectors.ts';

test('a stuck sync can be manually retried when the helper lease expires', () => {
  const sync = { status: 'syncing' as const, lastSeen: new Date(0).toISOString() };
  assert.equal(staleSync(sync, 300_000), false);
  assert.equal(staleSync(sync, 300_001), true);
  assert.equal(staleSync({ ...sync, status: 'complete' }, 300_001), false);
});

test('the visibility gap uses the source inventory even when local notes have been retained', () => {
  const inventory = { expected: 120, scanned: 102, imported: 134 };
  assert.equal(inventoryGap(inventory), 18);
  assert.equal(inventoryGap({ expected: null, scanned: 0 }), null);
  assert.equal(inventoryGap({ expected: 12, scanned: 13 }), 0);
});

test('source links reject unsafe schemes, credentials and lookalike origins', () => {
  const source = { provider: 'rednote', kind: 'post' as const };
  const slug = '/explore/1234567890abcdef01234567';
  const url = 'https://www.rednote.com' + slug;
  assert.equal(sourceHref({ ...source, url: url + '?tracking=example#hash' }), url);
  assert.equal(sourceHref({ ...source, url: 'https://www.rednote.com.example.org' + slug }), undefined);
  assert.equal(sourceHref({ ...source, url: 'https://example.org@www.rednote.com' + slug }), undefined);
  assert.equal(sourceHref({ ...source, url: 'javascript:alert(0)' }), undefined);
  assert.equal(sourceHref({ ...source, url: 'not a URL' }), undefined);
  const link = { provider: 'another', kind: 'link' as const };
  assert.equal(sourceHref({ ...link, url: 'https://example.org/foo' }), 'https://example.org/foo');
  assert.equal(sourceHref({ ...link, url: 'http://example.org' }), undefined);
  assert.equal(sourceName('rednote', 'zh'), '小红书');
  assert.equal(sourceName('another', 'en', 'Another'), 'Another');
});

test('browser bookmarks keep page fragments and GitHub links cannot point to a different host', () => {
  const source = {
    provider: 'bookmarks',
    kind: 'link' as const,
    url: 'https://example.org/guide#chapter',
  };
  assert.equal(sourceHref(source), source.url);
  assert.equal(sourceName('bookmarks', 'zh'), '浏览器书签');
  const star = { ...source, provider: 'github', url: 'https://github.com/example/project' };
  assert.equal(sourceHref(star), star.url);
  assert.equal(
    sourceHref({ ...star, url: 'https://github.com.example.org/example/project' }),
    undefined,
  );
  assert.equal(sourceName('github', 'zh'), 'GitHub Stars');
});
