// Standalone product site. Never point this check at an account or an API.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const base = pathToFileURL(resolve('web/target/Memora.html')).href;
let scans = 0;
async function scan(page) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  if (!process.env.QA_AXE) return;
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ url: '/qa-axe.js' });
  const violations = await page.evaluate(async () =>
    (
      await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      })
    ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  );
  assert.deepEqual(violations, []);
  scans++;
}
async function test(browser, width, origin) {
  const page = await browser.newPage({ viewport: { width, height: 870 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('request', (req) => {
    if (
      /^https?:/.test(req.url()) &&
      (!origin ||
        !req.url().startsWith(origin) ||
        req.url().includes('/api/') ||
        req.url().includes('/guest/'))
    )
      errors.push(req.url());
  });
  if (process.env.QA_AXE)
    await page.route(origin + 'qa-axe.js', (route) =>
      route.fulfill({ contentType: 'text/javascript', path: require.resolve('axe-core/axe.min.js') }),
    );
  await page.goto(origin || base);
  for (const lang of ['en', 'zh-CN']) {
    if (lang !== 'en') await page.locator('button.language').click();
    await page.waitForSelector('html[lang="' + lang + '"] .brand');
    await page.evaluate(() => document.fonts.ready);
    await scan(page);
    for (const locator of ['.print', '.stick', '.reply button:first-child', '.reply button:last-child']) {
      await page.locator(locator).click();
      await page.locator('dialog[open] .copy').waitFor();
      if (locator === '.print') await scan(page);
      await page.keyboard.press('Escape');
    }
    for (const i of [1, 2, 0]) {
      const btn = page.locator('.steps button[aria-pressed]').nth(i);
      await btn.click();
      assert.equal(await btn.getAttribute('aria-pressed'), 'true');
    }
    for (const i of [1, 2, 3, 0]) {
      const btn = page.locator('.topics button').nth(i);
      await btn.click();
      assert.equal(await btn.getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('.trail a').count(), 4);
    }
    for (const i of [1, 2, 0]) {
      await page.locator('.report .filters button').nth(i).click();
      assert.ok((await page.locator('caption').innerText()).includes(i === 0 ? '162' : '81'));
      assert.equal(
        await page.locator('.scoreArea').evaluate((n) => n.scrollWidth <= n.clientWidth + 1),
        true,
      );
    }
    for (const i of [1, 2, 3, 0]) {
      await page.locator('.cases button').nth(i).click();
      assert.equal(await page.locator('.sample dd').count(), 4);
    }
    await scan(page);
    await page.locator('.tourCard .source').click();
    await page.locator('dialog[open]').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(
      await page.evaluate(() => Array.from(document.images).every((img) => img.naturalWidth > 0)),
      true,
    );
  }
  await page.locator('.actions .sun').click();
  await page.locator('.guestTitle').waitFor();
  for (const lang of ['zh-CN', 'en']) {
    if (lang === 'en') await page.locator('button.language').click();
    await scan(page);
    await page.locator('.prompts button').first().click();
    assert.equal(await page.locator('.evidence').count(), 2);
    await scan(page);
    await page.locator('.evidence').first().click();
    await page.locator('dialog[open] .fullImage').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.answerHeading button').click();
    await page.locator('.filters button').nth(1).click();
    assert.equal(await page.locator('.guestCard').count(), 6);
    await page.locator('.tools .sun').click();
    await page.locator('.guestEdit input').fill('Guest test');
    await page.locator('.guestEdit textarea').fill('Synthetic word Kestrel');
    await scan(page);
    await page.locator('.guestEdit button[type=submit]').click();
    await page.locator('.ask input').fill('Kestrel');
    await page.locator('.ask input').press('Enter');
    await page.locator('.evidence').click();
    await page.locator('dialog .btn').click();
    await page.locator('.guestEdit textarea').fill('New synthetic body');
    await page.locator('.guestEdit button[type=submit]').click();
    assert.equal(await page.locator('.answer').count(), 0);
    await page.locator('.guestCard').filter({ hasText: 'New synthetic body' }).click();
    await page.locator('.modalActions button').first().click();
    await page.locator('.modalActions button').last().click();
    assert.equal(await page.locator('.guestCard').count(), 13);
    await page.locator('.guestCard').first().click();
    await page.locator('.modalActions button').first().click();
    await page.locator('.modalActions button').last().click();
    assert.equal(await page.locator('.guestCard').count(), 12);
    await page.locator('.reset').click();
    await page.locator('dialog .btn').click();
    assert.equal(await page.locator('.guestCard').count(), 13);
  }
  await page.locator('.exit').click();
  await page.locator('.hero').waitFor();
  assert.deepEqual(errors, []);
  await page.close();
}
(async () => {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
    headless: true,
  });
  const { preview } = await import('../../web/showcase/server.ts');
  const site = preview(false);
  try {
    // axe reads stylesheets via XHR, so run its checks on a fresh loopback origin.
    site.listen(0, '127.0.0.1');
    await require('node:events').once(site, 'listening');
    const origin = 'http://127.0.0.1:' + site.address().port + '/';
    for (const width of [320, 390, 834, 1440])
      await test(browser, width, process.env.QA_AXE ? origin : undefined);
    console.log('Showcase passed in both languages at 4 widths, ' + scans + ' accessibility scans.');
  } finally {
    site.close();
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
