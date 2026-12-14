// Exercise real PDFKit and Whisper archives without a microphone or personal files.
'use strict';
const assert = require('node:assert/strict');
const {mkdtempSync, readFileSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {execFileSync} = require('node:child_process');
const {chromium} = require('playwright-core');
const {client, origin} = require('./support.cjs');
assert.equal(origin, 'http://127.0.0.1:18150');

function speech() {
  const dir = mkdtempSync(join(tmpdir(), 'memora-voice-'));
  try {
    const source = join(dir, 'clip.aiff'), wav = join(dir, 'clip.wav');
    execFileSync('/usr/bin/say', ['-o', source,
      'On Saturday afternoon, bring a sketchbook and a blue bicycle to the meeting. ' +
      'On Wednesday morning, the watercolor class will review a landscape painting in the main hall.']);
    execFileSync('/usr/bin/afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', source, wav]);
    const buffer = readFileSync(wav);
    assert.ok(buffer.length > 32000, 'macOS needs a local system voice to synthesize the test fixture');
    return buffer;
  } finally {
    rmSync(dir, {recursive:true, force:true});
  }
}

async function run() {
  const audio = speech();
  const browser = await chromium.launch({channel:'chrome', headless:true});
  try {
    const fixture = await browser.newPage();
    await fixture.setContent('<p>Workshop key 358</p><p style="break-before:page">周末绘画课</p>');
    const pdf = await fixture.pdf();
    await fixture.close();
    const context = await browser.newContext({viewport:{width:320, height:768}, locale:'en-US', isMobile:true, hasTouch:true,
      acceptDownloads:true});
    const user = await client(context.request);
    await user.register();
    const flags = await user.api('media');
    assert.ok(flags.pdf && flags.voice, 'Install the tools and check memora.media.directory');
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', req => { if (req.url().startsWith('http') && new URL(req.url()).origin !== origin) errors.push('Unexpected network request'); });
    const el = s => page.locator(s);
    const body = el('#editor [name=content]');
    const input = el('#media-panel input[type=file]');
    const click = s => el(s).click();
    const segment = el('#reader-media .segment');
    async function downloadOriginal(original) {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        click('#reader-media a[download]'),
      ]);
      assert.ok(readFileSync(await download.path()).equals(original), 'Downloaded bytes differ from the uploaded original');
      await download.delete();
    }
    await page.goto(origin);
    await click('#mobile-create');
    await click('#import-link');
    await el('#media-panel [type=url]').fill('javascript:void(0)');
    await click('#media-panel .primary');
    await el('#media-panel .error').waitFor();
    await el('#media-panel [type=url]').fill('https://example.test/notes');
    await el('#media-panel .archive-link input').uncheck();
    await click('#media-panel .primary');
    assert.equal(await body.inputValue(), 'https://example.test/notes');
    await click('#import-voice');
    await click('#media-cancel');
    await el('#media-panel').waitFor({state:'detached'});
    assert.equal(await body.inputValue(), 'https://example.test/notes');
    await click('#save');
    await el('.collection-card').filter({hasText:'example.test'}).click();
    assert.equal(await el('#reader-body a').getAttribute('href'), 'https://example.test/notes');
    assert.equal(await el('#reader-media .archive').count(), 0);
    await click('#close-reader');
    console.log('PASS URL validation, clickable saved link and draft protection');
    await click('#language');
    await click('#mobile-create');
    await click('#import-pdf');
    await input.setInputFiles({name:'Workshop.pdf', mimeType:'application/pdf', buffer:pdf});
    await el('#media-panel').waitFor({state:'detached'});
    assert.match(await el('#photo-draft .attachment-row').innerText(), /Workshop\.pdf/);
    await click('#save');
    await el('.collection-card').filter({hasText:'Workshop'}).click();
    await segment.first().waitFor({timeout:90000});
    assert.equal(await el(".page-strip button").count(), 2);
    assert.match(await segment.first().innerText(), /Workshop key 358/);
    await el(".page-strip button").nth(1).click();
    assert.match((await segment.first().innerText()).replace(/\s/g,''), /周末绘画课/);
    assert.match(await segment.first().locator('a').getAttribute('href'), /#page=2$/);
    await downloadOriginal(pdf);
    await click('#close-reader');
    console.log('PASS bilingual PDF archive, page 2 link and byte-identical original');
    await click('#mobile-create');
    await click('#import-voice');
    await input.setInputFiles({name:'Meeting.wav', mimeType:'audio/wav', buffer:audio});
    assert.ok(await el('#media-panel audio').isVisible());
    assert.ok(await page.evaluate(() => Array.from(document.querySelectorAll('html,dialog[open]')).every(e => e.scrollWidth <= e.clientWidth + 1)));
    await click('#media-panel .primary');
    await el('#media-panel').waitFor({state:'detached', timeout:70000});
    assert.match(await el('#photo-draft .attachment-row').innerText(), /Meeting\.wav/);
    await click('#save');
    await el('.collection-card').filter({hasText:'Meeting'}).click();
    await segment.first().waitFor({timeout:120000});
    assert.match((await segment.allInnerTexts()).join(' '), /bicycle/i);
    await downloadOriginal(audio);
    const player = el('#reader-media audio');
    await player.evaluate(a => { a.muted = true; });
    await segment.last().locator('button').click();
    await page.waitForFunction(() => {
      const player = document.querySelector('#reader-media audio');
      return player && player.currentTime > 0 && !player.paused;
    });
    await player.evaluate(a => a.pause());
    await click('#close-reader');
    assert.equal((await user.api('memories/browse')).notes.length, 3);
    await click('#filter-voice');
    await el('#notes:not([aria-busy]) .collection-card.voice').filter({hasText: 'Meeting'}).waitFor();
    assert.equal(await el('.collection-card').count(), 1);
    assert.equal(await el('.collection-card audio').count(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS local transcription, original audio download, segment playback and filtering');
  } finally {
    await browser.close();
  }
}
run().catch(error => {console.error(error); process.exitCode = 1;});
