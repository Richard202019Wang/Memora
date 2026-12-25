// Serve only the isolated build's static assets. Every API response is a fixture.
'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const origin = 'http://127.0.0.1:18150';
const currentBundle = require('node:path').resolve(__dirname, '../../memora-server/target/classes/static/assets/memora.js');

function pageSource(attachmentId, title, position = 2) {
  const origin = {attachmentId, kind: 'pdf', ordinal: position - 1, position, name: title + '.pdf'};
  return {text: title, source: {id: 17, title, quote: title + ' booking', origin}};
}

async function check(browser, zh) {
  const viewport = {width: zh ? 320 : 1160, height: 800};
  const page = await browser.newPage({viewport, serviceWorkers: 'block'});
  page.setDefaultTimeout(8000);
  const errors = [], votes = [], queries = [];
  const first = pageSource(21, 'Outbound'), second = pageSource(22, 'Arrival');
  const other = {text: 'Return', source: {id: 33, title: 'Return', quote: 'Second leg'}};
  const revision = {text: 'Updated', source: {id: 44, title: 'Updated', quote: 'New departure'}};
  const cases = [
    [first, second, other],
    [second, first, revision], // One new note, one missing note.
    [other, pageSource(22, 'Arrival', 3), pageSource(23, 'Revised')], // A new page and a new file.
    [other, second, first], // The same sources in a different order.
  ];
  const question = zh ? '之前的行程安排在哪里？' : 'What were the travel plans?';
  const draft = zh ? '下一次活动呢？' : 'When is the next event?';
  const language = zh ? 'en' : 'zh';
  const changed = zh ? 'zh' : 'en';
  const revisions = {17: 4, 33: 9};
  const delayed = Promise.withResolvers();
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', async route => {
    const req = route.request();
    const {origin: host, pathname} = new URL(req.url());
    if (host === origin && req.method() === 'GET' &&
        (pathname === '/' || pathname === '/styles.css' || pathname.startsWith('/assets/'))) {
      if (pathname === '/assets/memora.js' && process.argv.includes('--current-bundle')) {
        return route.fulfill({path: currentBundle});
      }
      return route.continue();
    }
    if (host === origin && pathname.startsWith('/api/v1/')) {
      const path = pathname.slice('/api/v1/'.length);
      if (req.method() === 'GET') {
        if (path === 'session') return route.fulfill({json: {username: 'review-test', csrfToken: 'fixture'}});
        if (path === 'profile/preferences') return route.fulfill({json: {answerLanguage: 'auto'}});
        if (/^memories\/\d+$/.test(path)) return route.fulfill({json:{id:Number(path.split('/')[1]), title:'Sample', content:'Sample note', createdAt:'2026-01-01T00:00:00Z'}});
        if (path === 'memories/browse') return route.fulfill({json: {notes: [], more: false}});
        if (path === 'reminders' || path === 'purposes' || path === 'connectors') return route.fulfill({json: []});
        if (path === 'imports/latest') return route.fulfill({status: 204});
      } else if (req.method() === 'POST' && req.headers()['x-csrf-token'] === 'fixture') {
        const input = req.postDataJSON();
        if (path === 'assistant/feedback') {
          votes.push(input);
          return route.fulfill({json: {id: 71, revision: votes.length, kind: input.kind,
            question: input.question, sources: [], rejected: [], updatedAt: '2026-01-01T00:00:00Z'}});
        }
        if (path === 'assistant/stream') {
          queries.push(input);
          if (queries.length === cases.length + 1) {
            await delayed.promise;
            return route.abort('aborted').catch(() => {});
          }
          const findings = cases[queries.length - 1];
          if (findings) {
            const data = {status: 'answered', findings, sourceVersions:
              findings.includes(revision) ? {17: 4, 44: 6} : revisions};
            return route.fulfill({contentType: 'application/x-ndjson',
              body: JSON.stringify({event: 'result', data}) + '\n'});
          }
        }
      }
    }
    errors.push(req.method() + ' ' + pathname);
    return route.abort();
  });

  const input = page.locator('#ask-question');
  const picker = page.locator('#answer-language');
  const cards = page.locator('#ask-history article');
  const review = page.locator('#ask-history .feedback-review');
  const titles = i => cards.nth(i).locator('.answer-source strong').allTextContents();
  try {
    await page.goto(origin + '/#ask');
    await input.waitFor();
    if (zh) await page.locator('#language').click();
    await picker.selectOption(language);
    await input.fill(question);
    await page.locator('#ask-form [type=submit]').click();
    await review.waitFor();
    const initial = ['Outbound', 'Arrival', 'Return'];
    assert.deepEqual(await titles(0), initial);
    assert.deepEqual(queries, [{question, language, scanAll: false}]);
    assert.equal(votes.length, 0);

    for (const kind of ['helpful', 'incorrect']) {
      await page.locator('.feedback-' + kind).click();
      await page.locator('.feedback-' + kind + '[aria-pressed=true]').waitFor();
      assert.equal(await page.locator('#feedback-dialog').count(), 0);
      const key = kind === 'helpful' ? 'sourceIds' : 'rejectedIds';
      assert.deepEqual(votes.at(-1), {question, kind, [key]: [17, 33], sourceVersions: revisions});
    }
    assert.equal(votes.length, 2);
    await input.fill(draft);
    await page.locator('.ask-options').click();
    await picker.selectOption(changed);
    await review.click();
    const hints = page.locator('#ask-history article > .feedback-hint');
    await hints.filter({hasText: zh ? /新增 1 条.*原有 1 条/ : /1 new.*1 earlier/}).waitFor();
    assert.deepEqual(await titles(0), ['Arrival', 'Outbound', 'Updated']);
    assert.deepEqual(await titles(1), initial);
    assert.equal(await cards.count(), 2);
    assert.equal(await review.count(), 1);
    await review.click();
    await hints.filter({hasText: zh ? /新增 2 条.*原有 2 条/ : /2 new.*2 earlier/}).waitFor();
    assert.deepEqual(await titles(0), ['Return', 'Arrival', 'Revised']);
    assert.match(await cards.first().locator('.source-locator').first().innerText(), zh ? /第 3 页/ : /Page 3/);
    assert.deepEqual(await titles(2), initial);
    await review.click();
    await hints.filter({hasText: zh ? '来源未变' : 'No change in sources'}).waitFor();
    assert.deepEqual(await titles(0), ['Return', 'Arrival', 'Outbound']);
    assert.equal(await cards.count(), 4);
    assert.equal(await input.inputValue(), draft);
    assert.equal(await picker.inputValue(), changed);

    await Promise.all([page.waitForRequest('**/assistant/stream'), review.click()]);
    await page.locator('#stop-search').waitFor();
    assert.ok(await review.isDisabled());
    await page.locator('#stop-search').click();
    delayed.resolve();
    await page.locator('#ask-status').filter({hasText: zh ? '已停止等待' : 'Stopped waiting'}).waitFor();
    assert.equal(await cards.count(), 4);
    assert.deepEqual(await titles(3), initial);
    assert.equal(await input.inputValue(), draft);
    assert.equal(await picker.inputValue(), changed);
    assert.ok(await review.isEnabled());
    assert.equal(await page.locator('[name=scanAll]').isChecked(), false);
    assert.deepEqual(queries.slice(1), Array(4).fill({question, language, scanAll: true}));
    assert.equal(votes.length, 2, 'A review must never write feedback');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log('PASS', zh ? 'zh-CN 320px' : 'en 1160px',
      'one-click votes, original and revised citations, order-only review, language, draft and cancel');
  } finally {
    delayed.resolve();
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({channel: 'chrome', headless: true});
  try {
    for (const zh of [false, true]) await check(browser, zh);
  } finally {
    await browser.close();
  }
})().catch(e => {console.error(e); process.exitCode = 1;});
