// Exercise the actual static documents without using credentials or the private API.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { once } = require('node:events');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const siteRoot = 'https://richard202019wang.github.io/Memora/';
const pages = ['privacy', 'terms'];
async function check() {
  const { preview } = await import('../../web/showcase/server.ts');
  const server = preview();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' });
  const errors = [];
  let scans = 0;
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    page.setDefaultTimeout(5000);
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('request', (r) => {
      if (/^https?:/.test(r.url()) && (!r.url().startsWith(origin) || /\/(api|guest)\//.test(r.url())))
        errors.push(r.url());
    });
    if (process.env.QA_AXE)
      await page.route(origin + 'qa-axe.js', (route) =>
        route.fulfill({ contentType: 'text/javascript', path: require.resolve('axe-core/axe.min.js') }),
      );
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(origin);
      await page.waitForSelector('.policy-links');
      if (process.env.MEMORA_PREVIEWS && [390, 1440].includes(width))
        await page
          .locator('footer')
          .screenshot({ path: resolve(process.env.MEMORA_PREVIEWS, 'footer-' + width + '.png') });
      for (const kind of pages) {
        await page.locator('.policy-links a[href="./' + kind + '.html"]').click();
        for (const lang of ['en', 'zh-CN']) {
          if (lang !== 'en') await page.locator('.language').click();
          const file = kind + (lang === 'en' ? '' : '.zh') + '.html';
          assert.equal(page.url(), origin + file);
          assert.equal(await page.locator('html').getAttribute('lang'), lang);
          assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), siteRoot + file);
          assert.equal(await page.locator('h1').count(), 1);
          assert.equal(await page.locator('main section').count(), 7);
          assert.equal(await page.locator('script').count(), 0);
          await page.evaluate(() => document.fonts.ready);
          assert.ok(
            await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
            file + ' at ' + width,
          );
          assert.deepEqual(
            await page
              .locator('a[href^="#"]')
              .evaluateAll((links) =>
                links.filter((a) => !document.getElementById(a.hash.slice(1))).map((a) => a.hash),
              ),
            [],
          );
          if (process.env.MEMORA_PREVIEWS && [390, 1440].includes(width))
            await page.screenshot({
              path: resolve(process.env.MEMORA_PREVIEWS, file + '-' + width + '.png'),
            });
          if (process.env.QA_AXE) {
            await page.addScriptTag({ url: '/qa-axe.js' });
            const problems = await page.evaluate(async () =>
              (
                await window.axe.run(document, {
                  runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
                })
              ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
            );
            assert.deepEqual(problems, []);
            scans++;
          }
          await page.locator('nav a[href="#contact"]').click();
          await page.locator('#contact').waitFor();
          await page.locator('footer a[href="#top"]').click();
        }
        await page.locator('header .brand').click();
        await page.waitForSelector('html[lang="zh-CN"] .policy-links');
        assert.equal(await page.locator('.policy-links a[href$=".zh.html"]').count(), 2);
        await page.locator('button.language').click();
      }
    }
    await page.goto(pathToFileURL(resolve('web/target/Memora.html')).href);
    for (const name of pages)
      await page.locator('.policy-links a[href="' + siteRoot + name + '.html"]').waitFor();
    assert.deepEqual(errors, []);
    console.log(
      'Policy links and layouts passed in both languages at five widths. Accessibility scans:',
      scans,
    );
  } finally {
    await browser.close();
    server.close();
  }
}
check().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
