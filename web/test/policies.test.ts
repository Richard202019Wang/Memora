import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { preview } from '../showcase/server.ts';

test('the tour links to readable public policies without requiring the React app', async (t) => {
  // Build to a fresh set of strings even when tests run before the production site build.
  const { policyPages } = await import(new URL('../showcase/policies.mjs', import.meta.url).href);
  const pages = policyPages() as Record<string, string>;
  const home = await readFile(new URL('../showcase/index.html', import.meta.url), 'utf8');
  assert.deepEqual(Object.keys(pages).sort(), [
    'privacy.html',
    'privacy.zh.html',
    'terms.html',
    'terms.zh.html',
  ]);
  for (const [name, html] of Object.entries(pages)) {
    const zh = name.includes('.zh.');
    if (!zh) assert.ok(home.includes('href="./' + name + '"'));
    assert.ok(html.includes('<html lang="' + (zh ? 'zh-CN' : 'en') + '">'));
    assert.doesNotMatch(html, /<script|<form|<iframe|<base |@gmail\.com|localhost|127\.0\.0\.1/i);
    assert.match(html, /https:\/\/www.youtube.com\/t\/terms/);
    assert.match(html, /https:\/\/policies.google.com\/privacy/);
    if (name.startsWith('privacy'))
      assert.ok(html.includes('security.google.com/settings/security/permissions'));
    for (const [, file, id] of html.matchAll(/href="(?:\.\/)?([\w.]+\.html)?#([\w-]+)"/g)) {
      if (id !== 'zh') assert.ok((pages[file] ?? html).includes('id="' + id + '"'));
    }
  }
  const server = preview();
  t.after(() => server.close());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  for (const file of ['policies.mjs', 'privacy.html.bak', '.env', 'api/v1/session']) {
    const res: Response = await fetch('http://127.0.0.1:' + address.port + '/' + file);
    assert.equal(res.status, 404);
  }
});
