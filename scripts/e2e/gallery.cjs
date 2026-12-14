// Synthetic originals, a disposable Mailpit account and a touch-sized Chromium viewport.
'use strict';
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { chromium } = require('playwright-core');
const { origin, client } = require('./support.cjs');
assert.equal(origin, 'http://127.0.0.1:18150');

async function photos(page) {
  const files = [];
  for (const [name, color] of [
    ['Dawn', '#ffbd85'],
    ['Harbor', '#9bd4ed'],
    ['Evening', '#d2bbfa'],
  ]) {
    const data = await page.evaluate(
      ({ name, color }) => {
        const canvas = document.createElement('canvas');
        canvas.width = 660;
        canvas.height = 360;
        const c = canvas.getContext('2d');
        c.fillStyle = color;
        c.fillRect(0, 0, 660, 360);
        c.fillStyle = '#fff5d1';
        c.beginPath();
        c.arc(478, 133, 74, 0, 2 * Math.PI);
        c.fill();
        c.fillStyle = '#466393';
        c.fillRect(0, 191, 660, 169);
        c.fillStyle = '#fff';
        c.font = 'bold 44px system-ui';
        c.fillText(name, 33, 306);
        return canvas.toDataURL().split(',')[1];
      },
      { name, color },
    );
    files.push({ name: name + '.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') });
  }
  return files;
}

async function run() {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      locale: 'en-US',
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    const user = await client(page.context().request);
    await user.register();
    page.setDefaultTimeout(9000);
    const el = (selector) => page.locator(selector);
    const failures = [];
    let scans = 0;
    page.on('pageerror', (error) => failures.push(error.message));
    async function check(name) {
      await page.evaluate(() => document.fonts.ready);
      const photo = el('#reader-media .original-photo img');
      if (await photo.count()) {
        await photo.evaluate((img) => img.decode());
        const box = await photo.boundingBox();
        assert.ok(
          box && box.width > 200 && box.height > 90,
          'Full photo should be visible below the thumbnails',
        );
      }
      if (process.env.QA_SHOTS)
        await page.screenshot({
          path: join(process.env.QA_SHOTS, 'gallery-' + name + '.png'),
          animations: 'disabled',
        });
      const overflow = await el('dialog[open]').evaluate((d) => d.scrollWidth - d.clientWidth);
      if (overflow > 1) failures.push([name, 'dialog horizontal overflow', overflow]);
      if (!process.env.QA_AXE) return;
      if (!(await page.evaluate(() => Boolean(window.axe))))
        await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
      const issues = await page.evaluate(async () =>
        (
          await window.axe.run(document, {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          })
        ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
      );
      scans++;
      if (issues.length) failures.push([name, issues]);
    }
    await page.goto(origin);
    const images = await photos(page);
    const draft = el('.attachment-row');
    const gallery = el('#reader-media .archive-rail button');
    const title = 'A day on the waterfront';
    const card = el('.collection-card').filter({ hasText: title });
    const row = (name) => draft.filter({ hasText: name });
    const order = () => el('.attachment-info strong').allTextContents();
    const save = async () => {
      const [response] = await Promise.all([
        page.waitForResponse(
          (r) => r.url().includes('/api/v1/memories') && ['PUT', 'POST'].includes(r.request().method()),
        ),
        el('#save').click(),
      ]);
      assert.ok(response.ok(), 'Save returned HTTP ' + response.status());
      await el('#composer').waitFor({ state: 'detached' });
      return response.json();
    };
    await el('#mobile-create').click();
    await el('#editor [name=title]').fill(title);
    await el('#photo-file').setInputFiles(images);
    await draft.last().waitFor();
    assert.equal(await draft.count(), 3);
    await row('Harbor').locator('[aria-pressed]').tap();
    await page.getByRole('combobox', { name: 'Position of Evening.png' }).press('ArrowUp');
    assert.deepEqual(await order(), ['Dawn.png', 'Evening.png', 'Harbor.png']);
    await draft.last().scrollIntoViewIfNeeded();
    await check('edit');
    const saved = await save();
    const endpoint = origin + '/api/v1/memories/' + saved.id;
    assert.deepEqual(await (await user.http.get(endpoint + '/image')).body(), images[1].buffer);
    await card.click();
    await gallery.first().waitFor();
    assert.equal(await gallery.count(), 3);
    assert.equal(await gallery.last().getAttribute('aria-pressed'), 'true');
    await gallery.nth(1).tap();
    await el('.archive .original-photo img[alt="Evening.png"]').evaluate((img) => img.decode());
    await check('reader');
    await el('#edit-note').click();
    await page.getByRole('button', { name: 'Remove Harbor.png' }).tap();
    await page.getByRole('combobox', { name: 'Position of Dawn.png' }).selectOption({value:'1'});
    assert.deepEqual(await order(), ['Evening.png', 'Dawn.png']);
    await check('reorder');
    const updated = await save();
    assert.deepEqual(
      updated.attachments.map((a) => a.id),
      [saved.attachments[1].id, saved.attachments[0].id],
    );
    assert.equal((await user.http.get(endpoint + '/attachments/' + saved.attachments[2].id)).status(), 404);
    assert.deepEqual(await (await user.http.get(endpoint + '/image')).body(), images[0].buffer);
    await page.reload();
    await el('#language').click();
    await card.click();
    await gallery.first().waitFor();
    assert.equal(await gallery.count(), 2);
    await gallery.first().tap();
    await el('.archive .original-photo img').evaluate((img) => img.decode());
    await check('reader-zh');
    await page.setViewportSize({ width: 320, height: 740 });
    await gallery.last().tap();
    await el('.archive .original-photo img[alt="Dawn.png"]').evaluate((img) => img.decode());
    await check('narrow-zh');
    await el('#edit-note').click();
    await row('Dawn').scrollIntoViewIfNeeded();
    await check('narrow-edit');
    await el('#cancel').click();
    await el('#composer').waitFor({ state: 'detached' });
    if (!(await el('#note-reader').isVisible())) await card.click();
    await el('#delete-note').click();
    await el('#confirm-delete').click();
    await card.waitFor({ state: 'detached' });
    assert.equal((await user.api('profile/storage')).usedBytes, 0);
    assert.deepEqual(failures, []);
    console.log(
      'PASS gallery upload, cover, keyboard and touch reorder, removal, reload, bilingual reader and byte recovery',
      scans,
      'accessibility scans',
    );
  } finally {
    await browser.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
