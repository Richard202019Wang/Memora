// One disposable account. Keep the normal notebook and outbound mail out of this test.
'use strict';
const assert = require('node:assert/strict');
const {chromium} = require('playwright-core');
const {origin, client} = require('./support.cjs');
assert.equal(origin, 'http://127.0.0.1:18150');

async function layout(page, width) {
  await page.setViewportSize({width, height: 844});
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const boxes = await page.locator('#notes .tile').evaluateAll(nodes =>
    nodes.map(n => n.getBoundingClientRect().toJSON()));
  for (const [i, a] of boxes.entries()) {
    assert.ok(a.width > 0 && a.height > 0 && a.left >= -1 && a.right <= width + 1, 'Tile outside ' + width);
    for (const b of boxes.slice(i + 1)) {
      assert.ok(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1,
        'Overlapping tiles at ' + width);
    }
  }
}

async function run() {
  const browser = await chromium.launch({channel: 'chrome', headless: true});
  try {
    const context = await browser.newContext({locale: 'en-US', reducedMotion: 'reduce', serviceWorkers: 'block'});
    const user = await client(context.request);
    await user.register();
    const samples = [
      {title:'Packing', content:'- [x] Sketchbook\n- [ ] Camera'},
      {title:'Long note', content:'Leave room for the postcards. '.repeat(15)},
      {title:'明信片', content:'周六寄出去。'},
      {title:'Voice two', content:'Take the ferry.', voice:true},
      {title:'Voice one', content:'Visit the lighthouse.', voice:true},
      {title:'Literal text', content:'Visit the lighthouse. <em>晚霞</em>'}
    ];
    for (const note of samples) await user.api('memories', 'POST', note, 201);
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const el = s => page.locator(s);
    const count = n => page.waitForFunction(expected => !document.querySelector('#notes[aria-busy]') &&
      document.querySelectorAll('#notes .collection-card').length === expected, n);
    const literal = el('.tile:has(.collection-card)').filter({hasText:'Literal text'});
    const heart = literal.locator('.favorite');
    await page.goto(origin);
    await count(samples.length);
    assert.ok((await literal.textContent()).includes('<em>晚霞</em>'));
    assert.equal(await literal.locator('em').count(), 0);
    assert.equal(await el('.tasks .done').textContent(), 'Sketchbook');
    assert.equal(await el('.tasks .todo').textContent(), 'Camera');
    for (const width of [390, 320, 1440]) await layout(page, width);
    console.log('PASS board geometry at 390, 320 and 1440 px, task lists and literal markup');

    assert.equal(await heart.getAttribute('aria-pressed'), 'false');
    await heart.click();
    await literal.locator('.favorite[aria-pressed=true]').waitFor();
    await page.reload();
    await count(samples.length);
    assert.equal(await heart.getAttribute('aria-pressed'), 'true');
    await el('#filter-favorites').click();
    await count(1);
    await el('#view-list').click();
    await el('#notes[data-view=list]').waitFor();
    await heart.click();
    await el('#notes.empty-library').waitFor();
    await el('#filter-all').click();
    await count(samples.length);
    assert.equal(await heart.getAttribute('aria-pressed'), 'false');
    await el('#view-grid').click();
    await el('#notes[data-view=grid]').waitFor();
    await el('#library-search').fill('lighthouse');
    await count(2);
    await el('#filter-voice').click();
    await count(1);
    assert.equal(await el('.collection-card.voice strong').textContent(), 'Voice one');
    assert.deepEqual(errors, []);
    console.log('PASS favorites survive reload, removal in list view, grid search and voice filtering');
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
