// Standalone product site. Never point this check at an account or an API.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const base = pathToFileURL(resolve('web/target/site/index.html')).href;
let scans = 0;
async function scan(page) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  if (!process.env.QA_AXE) return;
  if (!(await page.evaluate(() => !!window.axe)))
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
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
async function test(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 870 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) errors.push(req.url());
  });
  await page.goto(base);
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
    await page.locator('.tourCard .source').click();
    await page.locator('dialog[open]').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(
      await page.evaluate(() => Array.from(document.images).every((img) => img.naturalWidth > 0)),
      true,
    );
  }
  assert.deepEqual(errors, []);
  await page.close();
}
(async () => {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
    headless: true,
  });
  try {
    for (const width of [320, 390, 834, 1440]) await test(browser, width);
    console.log('Showcase passed in both languages at 4 widths, ' + scans + ' accessibility scans.');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
