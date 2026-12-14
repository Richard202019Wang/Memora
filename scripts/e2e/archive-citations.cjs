// Exercise the real local reader and a PDF containing only invented information.
'use strict';
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { chromium } = require('playwright-core');
const { client, base, origin } = require('./support.cjs');

async function run() {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 810 } });
    const user = await client(page.context().request);
    await user.register();
    await page.setContent(
      '<p>The garden club meets on Fridays.</p><p style="break-before:page">The theater rehearsal takes place in Juniper Hall.</p><p style="break-before:page">Print the new posters on Monday.</p>',
    );
    const pdf = await page.pdf();
    await page.goto(origin);
    await page.click('#new-note');
    await page.click('#import-pdf');
    await page
      .locator('#media-panel input[type=file]')
      .setInputFiles({ name: 'Program.pdf', mimeType: 'application/pdf', buffer: pdf });
    await page.locator('#media-panel').waitFor({ state: 'detached' });
    const [saved] = await Promise.all([
      page.waitForResponse((r) => r.url() === base + 'memories' && r.request().method() === 'POST'),
      page.click('#save'),
    ]);
    assert.equal(saved.status(), 201);
    const note = await saved.json();
    await user.ready([note.id]);
    await page.click('#ask-link');
    await page.fill('#ask-question', 'Where should we go for the theater rehearsal?');
    const [stream] = await Promise.all([
      page.waitForResponse((r) => r.url() === base + 'assistant/stream'),
      page.click('#ask-form [type=submit]'),
    ]);
    assert.equal(stream.status(), 200);
    await stream.finished();
    await page.locator('#ask-form[aria-busy=false]').waitFor();
    const source = page.locator('#ask-history .answer-source');
    assert.equal(await source.count(), 1, await page.locator('#ask-history').innerText());
    assert.match(await source.locator('.source-locator').innerText(), /Program.pdf.*page 2/i);
    await source.click();
    const cited = page.locator('#source-dialog .segment[data-cited=true]');
    await cited.waitFor();
    assert.match(await cited.locator('mark').innerText(), /Juniper Hall/);
    const file = await page.locator('#source-dialog a[href$="#page=2"]').first().getAttribute('href');
    assert.ok(file.includes('/' + note.id + '/attachments/' + note.attachments[0].id));
    assert.deepEqual(await (await page.request.get(new URL(file, origin).href)).body(), pdf);
    if (process.env.QA_OUTPUT)
      await page.screenshot({ path: join(process.env.QA_OUTPUT, 'citation-pdf.png') });
    console.log('PASS unmocked question, page 2 locator, highlighted quote and byte-identical source PDF');
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
