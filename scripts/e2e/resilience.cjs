// Simulate slow and missing responses with local static files. No account or server needed.
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '../../memora-server/target/classes/static');

async function run(browser, zh) {
  const page = await browser.newPage({viewport: zh ? {width: 320, height: 780} : {width: 1160, height: 820}});
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  let retrying = true, attempts = 0, releaseSave;
  const question = zh ? '我要还什么？' : 'What do I need to return?';
  const source = {id: 1, title: 'Equipment', quote: 'Return the tripod.'};
  const later = new Promise(resolve => { releaseSave = resolve; });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://memora.test') return route.abort();
    const name = url.pathname;
    if (!name.startsWith('/api/')) {
      const file = path.resolve(root, name === '/' ? 'index.html' : name.slice(1));
      if (!file.startsWith(root + path.sep)) return route.abort();
      return route.fulfill({path: file});
    }
    if (name.endsWith('/session')) return route.fulfill({json: {username: 'reader', providers: {}, mailMode: 'preview'}});
    if (name.endsWith('/preferences')) return route.fulfill({json: {answerLanguage: 'auto'}});
    if (name.endsWith('/browse')) return route.fulfill({json: {notes: [], more: false}});
    if (['/api/v1/connectors', '/api/v1/reminders', '/api/v1/purposes'].includes(name))
      return route.fulfill({json: []});
    if (name.endsWith('/stream')) {
      attempts++;
      const data = retrying ? {status: 'indexing', findings: []} :
        {status: 'answered', findings: [{text: 'The tripod.', source}]};
      return route.fulfill({contentType: 'application/x-ndjson', body: JSON.stringify({event: 'result', data}) + '\n'});
    }
    if (name.endsWith('/memories')) {
      await later;
      return route.fulfill({status: 503});
    }
    return route.fulfill({status: 404});
  });
  try {
    await page.clock.install();
    await page.goto('http://memora.test/#ask');
    const el = s => page.locator(s);
    const input = el('#ask-question'), ask = el('#ask-form [type=submit]');
    await input.waitFor();
    if (zh) await el('#language').click();
    await input.fill(question);
    await ask.click();
    const busy = el('#ask-status').filter({hasText: zh ? '建立索引' : 'Preparing more notes'});
    await busy.waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await el('#stop-search').click();
    await ask.waitFor();
    assert.equal(await input.inputValue(), question);
    assert.equal(await el('#ask-history article').count(), 0);
    await ask.click();
    await busy.waitFor();
    await page.clock.fastForward(61000);
    await ask.waitFor();
    assert.match(await el('#ask-status').innerText(), zh ? /后台/ : /background/);
    assert.equal(await input.inputValue(), question);
    const count = attempts;
    await page.clock.fastForward(5000);
    assert.equal(attempts, count);
    retrying = false;
    await ask.click();
    await el('.answer-source').click();
    const reader = page.getByRole(page.viewportSize().width >= 901 ? 'complementary' : 'dialog', {
      name: zh ? /已无法打开/ : /no longer available/,
    });
    await reader.waitFor();
    await page.keyboard.press('Escape');
    await reader.waitFor({state: 'hidden'});
    await el('#notes-link').click();
    await el(zh ? '#mobile-create' : '#new-note').click();
    for (const field of ['title', 'content']) {
      const target = el('#editor [name=' + field + ']');
      await target.focus();
      await target.fill(field);
      assert.notEqual(await target.evaluate(e => getComputedStyle(e).outlineStyle), 'none');
    }
    await el('#save').click();
    await page.keyboard.press('Escape');
    assert.ok(await el('#composer').isVisible());
    releaseSave();
    await el('#status').filter({hasText: /.+/}).waitFor();
    assert.equal(await el('#editor [name=content]').inputValue(), 'content');
    assert.ok(await el('#save').isEnabled());
    assert.deepEqual(errors, []);
    console.log(zh ? 'zh-CN 320px' : 'en 1160px', 'passed stop, deadline, retry, source error, focus and failed save checks');
  } finally {
    releaseSave();
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({channel: 'chrome', headless: true});
  try {
    for (const zh of [false, true]) await run(browser, zh);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
