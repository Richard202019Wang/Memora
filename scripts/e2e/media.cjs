// Exercise real PDFKit and Whisper previews without a microphone or personal files.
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
    execFileSync('/usr/bin/say', ['-o', source, 'On Saturday afternoon, bring a sketchbook and a blue bicycle to the meeting.']);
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
    await fixture.setContent('<p>Workshop key 358</p><p>周末绘画课</p>');
    const pdf = await fixture.pdf();
    await fixture.close();
    const context = await browser.newContext({viewport:{width:320, height:768}, locale:'en-US', isMobile:true, hasTouch:true});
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
    await page.goto(origin);
    await click('#mobile-create');
    await click('#import-link');
    await el('#media-panel [type=url]').fill('javascript:void(0)');
    await click('#media-panel .primary');
    await el('#media-panel .error').waitFor();
    await el('#media-panel [type=url]').fill('https://example.test/notes');
    await click('#media-panel .primary');
    assert.equal(await body.inputValue(), 'https://example.test/notes');
    await click('#import-voice');
    assert.equal(await body.inputValue(), 'https://example.test/notes');
    assert.equal(await el('#media-panel').count(), 0);
    await click('#save');
    await el('.collection-card').filter({hasText:'example.test'}).click();
    assert.equal(await el('#reader-body a').getAttribute('href'), 'https://example.test/notes');
    await click('#close-reader');
    console.log('PASS URL validation, clickable saved link and draft protection');
    await click('#language');
    await click('#mobile-create');
    await click('#import-pdf');
    await input.setInputFiles({name:'Workshop.pdf', mimeType:'application/pdf', buffer:pdf});
    await el('#media-panel').waitFor({state:'detached'});
    assert.match(await body.inputValue(), /Workshop key 358/);
    assert.match((await body.inputValue()).replace(/\s/g,''), /周末绘画课/);
    await click('#save');
    await el('.collection-card').filter({hasText:'Workshop'}).waitFor();
    console.log('PASS selectable English and Chinese text on a PDF page');
    await click('#mobile-create');
    await click('#import-voice');
    await input.setInputFiles({name:'Meeting.wav', mimeType:'audio/wav', buffer:audio});
    assert.ok(await el('#media-panel audio').isVisible());
    assert.ok(await page.evaluate(() => Array.from(document.querySelectorAll('html,dialog[open]')).every(e => e.scrollWidth <= e.clientWidth + 1)));
    await click('#media-panel .primary');
    await el('#media-panel').waitFor({state:'detached', timeout:70000});
    assert.match(await body.inputValue(), /bicycle/i);
    await click('#save');
    await el('.collection-card').filter({hasText:'Meeting'}).waitFor();
    assert.equal((await user.api('memories/browse')).notes.length, 3);
    await click('#filter-voice');
    await el('#notes:not([aria-busy]) .collection-card.voice').filter({hasText: 'Meeting'}).waitFor();
    assert.equal(await el('.collection-card').count(), 1);
    assert.equal(await el('.collection-card audio').count(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS synthetic voice preview, local transcription and three saved notes');
  } finally {
    await browser.close();
  }
}
run().catch(error => {console.error(error); process.exitCode = 1;});
