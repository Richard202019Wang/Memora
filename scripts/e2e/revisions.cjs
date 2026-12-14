// One signed-in browser with two independent editor views of a synthetic text note.
'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { client, base, origin } = require('./support.cjs');
async function run() {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const context = await browser.newContext({ locale: 'en-US' });
    const user = await client(context.request);
    await user.register();
    const initial = await user.api('memories', 'POST', { title: 'Glider', content: 'First version' }, 201);
    const path = 'memories/' + initial.id;
    const url = base + path;
    const a = await context.newPage(),
      b = await context.newPage();
    const open = async (page) => {
      await page.goto(origin);
      await page.locator('.collection-card').filter({ hasText: 'Glider' }).click();
    };
    async function act(page, method, selector, expected) {
      const [res] = await Promise.all([
        page.waitForResponse((r) => r.url().split('?')[0] === url && r.request().method() === method),
        page.click(selector),
      ]);
      assert.equal(new URL(res.url()).searchParams.get('revision'), String(initial.editRevision));
      assert.equal(res.status(), expected);
    }
    await Promise.all([open(a), open(b)]);
    await a.click('#edit-note');
    await a.fill('#editor [name=content]', 'Draft still here');
    await b.click('#delete-note');
    await user.api(path + '?revision=' + initial.editRevision, 'PUT', {
      title: 'Glider',
      content: 'Third device saved',
    });
    await act(a, 'PUT', '#save', 409);
    assert.equal(await a.locator('#editor [name=content]').inputValue(), 'Draft still here');
    await a.getByText(/Copy your draft/).waitFor();
    await act(b, 'DELETE', '#confirm-delete', 409);
    await b.getByText(/Reopen it before deleting/).waitFor();
    assert.equal((await user.api(path)).content, 'Third device saved');
    console.log('PASS stale edit and delete retain the current version and the unsaved text draft');
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
