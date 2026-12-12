// Use an empty, isolated Mailpit preview only. See docs/batches.md for both modes.
'use strict';
const assert = require('node:assert/strict');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {randomUUID} = require('node:crypto');
const {resolve} = require('node:path');
const {chromium} = require('playwright-core');
const {client, origin} = require('./support.cjs');
assert.equal(origin, 'http://127.0.0.1:18150');
const endpoint = 'imports';

async function workers() {
  const db = process.env.MEMORA_DB_URL || '';
  assert.match(db, /^jdbc:postgresql:\/\/127\.0\.0\.1:55432\/memora_[a-z0-9_]+_eval$/);
  assert.ok(process.env.MEMORA_DB_PASSWORD);
  const artifact = resolve(__dirname, '../../memora-server/target/memora-server-0.2.1-SNAPSHOT.jar');
  const run = async arg => {
    const {stdout} = await promisify(execFile)('java', ['-Dloader.main=com.memora.batch.BatchWorker',
      '-cp', artifact, 'org.springframework.boot.loader.launch.PropertiesLauncher', arg], {timeout: 60000});
    return Number(stdout.match(/Saved notes = (\d+)/)[1]);
  };
  const users = [await client(), await client()];
  try {
    for (const user of users) await user.register();
    const requests = users.map((_, owner) => ({
      requestId: randomUUID(),
      notes: Array.from({length: 12}, (_, i) => ({title: 'Draft ' + i, content: '专属内容 ' + owner + '-' + i}))
    }));
    for (const [i, user] of users.entries()) {
      const receipt = await user.api(endpoint, 'POST', requests[i], 202);
      assert.equal(receipt.saved, 0);
      assert.equal(receipt.total, 12);
      await users[1-i].api(endpoint + '/' + receipt.requestId, 'GET', undefined, 404);
    }
    assert.equal(await run('--once'), 1);
    const progress = () => Promise.all(users.map(u => u.api(endpoint + '/latest')));
    const first = await progress();
    assert.equal(first[0].saved + first[1].saved, 1, 'Disable the preview worker for this test.');
    for (const [i, user] of users.entries()) await user.api(endpoint, 'POST', requests[i], 202);
    const counts = await Promise.all([run('--drain'), run('--drain')]);
    assert.equal(counts[0] + counts[1], 23);
    assert.equal(await run('--drain'), 0);
    for (const [i, user] of users.entries()) {
      const receipt = await user.api(endpoint, 'POST', requests[i], 202);
      assert.equal(receipt.state, 'complete');
      assert.equal(receipt.saved, 12);
      const {notes} = await user.api('memories/browse');
      assert.deepEqual(notes.reverse().map(({title,content}) => ({title,content})), requests[i].notes);
    }
    console.log('PASS. 1 committed note before restart, ' + counts.join(' + ') +
      ' notes across two processes, 0 remaining. Both accounts have the exact expected notes.');
  } finally { await Promise.all(users.map(u => u.http.dispose())); }
}

async function mobile() {
  const browser = await chromium.launch({channel: 'chrome', headless: true});
  try {
    const page = await browser.newPage({viewport: {width: 320, height: 760}, isMobile: true, hasTouch: true});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const user = await client(page.context().request);
    await user.register();
    await page.goto(origin);
    await page.click('#language');
    await page.click('#batch-open');
    const picker = page.locator('#batch-dialog input[type=file]');
    await picker.setInputFiles([{name: 'empty.txt', mimeType: 'text/plain', buffer: Buffer.from('\n')}]);
    await page.locator('#batch-alert').filter({hasText: 'UTF-8'}).waitFor();
    const files = ['Workshop.txt', '公园.md'].map((name, i) => ({name, mimeType: 'text/plain', buffer: Buffer.from('文件 ' + i)}));
    await picker.setInputFiles(files);
    await page.locator('#batch-list li').last().waitFor();
    assert.equal(await page.locator('#batch-list li').count(), 2);
    assert.equal((await user.api('memories/browse')).notes.length, 0);
    await page.click('#batch-next');
    await page.locator('#batch-title').filter({hasText: '导入完成'}).waitFor();
    assert.equal(await page.locator('#batch-progress').getAttribute('value'), '2');
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('html,dialog[open]')].every(el => el.scrollWidth <= el.clientWidth)));
    await page.click('#batch-close');
    await page.reload();
    assert.deepEqual((await user.api('memories/browse')).notes.map(n => n.title), ['公园', 'Workshop']);
    assert.deepEqual(errors, []);
    console.log('PASS. Mobile rejected an empty file, previewed 2 notes, saved and reopened both titles.');
  } finally { await browser.close(); }
}

(process.argv.includes('--workers') ? workers() : mobile()).catch(e => {console.error(e); process.exitCode = 1;});
