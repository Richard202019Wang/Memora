// Exercise the packaged app through a fresh Chrome profile. No HTTP stubs, credentials or real notes.
const assert = require('node:assert/strict');
const {randomBytes} = require('node:crypto');
const {mkdtempSync, mkdirSync, writeFileSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {chromium} = require('playwright-core');
const {origin, base, identity, waitForCode, client} = require('./support.cjs');

const output = process.env.QA_OUTPUT || mkdtempSync(join(tmpdir(), 'memora-qa-'));
mkdirSync(output, {recursive: true});
const desktop = {width: 1440, height: 980};
const mobile = {width: 390, height: 844};
const path = 'assistant/feedback';
const passes = [];
const errors = [];
const accessibility = {};
async function audit(page, name) {
  if (process.env.QA_AXE !== '1') return;
  if (!await page.evaluate(() => Boolean(window.axe))) {
    await page.addScriptTag({path: require.resolve('axe-core/axe.min.js')});
  }
  accessibility[name] = await page.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']}
    });
    return result.violations.map(issue => ({
      id: issue.id, impact: issue.impact, instances: issue.nodes.map(n => ({selector: n.target, summary: n.failureSummary}))
    }));
  });
  writeFileSync(join(output, 'accessibility.json'), JSON.stringify(accessibility, null, 2));
}

function pass(label) {
  console.log('PASS', label);
  passes.push(label);
}

async function shot(page, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.locator('img:visible').evaluateAll(images =>
    Promise.all(images.filter(i => i.getBoundingClientRect().top < innerHeight).map(i => i.decode())));
  const overflow = await page.evaluate(() => Array.from(
    document.querySelectorAll('html, dialog[open]'),
    node => ({node: node.id || node.localName, overflow: node.scrollWidth - node.clientWidth})
  ));
  await page.screenshot({path: join(output, name + '.png'), animations: 'disabled', fullPage: page.viewportSize().width >= 768 && !(await page.locator('dialog[open]').count()),
    mask: name.startsWith('failure') ? [page.locator('input[type=password]:visible, input[name=code]:visible')] : []});
  await audit(page, name);
  assert.ok(overflow.every(x => x.overflow <= 1), name + ' horizontal overflow ' + JSON.stringify(overflow));
}

async function open(browser, phone) {
  const context = await browser.newContext({
    viewport: phone ? mobile : desktop, isMobile: phone, hasTouch: phone, locale: 'en-US',
    reducedMotion: 'reduce', serviceWorkers: 'block'
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => {
    if (r.status() >= 500 || (r.status() >= 400 && ['stylesheet', 'script', 'font'].includes(r.request().resourceType()))) {
      errors.push(r.status() + ' ' + new URL(r.url()).pathname);
    }
  });
  const user = await client(context.request);
  await page.goto(origin);
  await page.locator('#submit-auth').waitFor();
  const click = selector => page.locator(selector).click();
  const fill = (selector, value) => page.locator(selector).fill(value);
  async function submit(selector, endpoint, status) {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url() === base + endpoint && r.request().method() !== 'GET', {timeout: 60000}),
      click(selector)
    ]);
    assert.equal(response.status(), status, endpoint + ' returned ' + response.status());
    if (response.headers()['content-type']?.includes('json')) return response.json();
  }
  return {page, context, user, click, fill, submit, id: identity()};
}

async function register(test, phone) {
  const {page, submit, click, fill, id, user} = test;
  const mode = phone ? 'mobile-zh' : 'desktop-en';
  if (phone) await click('#language');
  assert.equal(await page.locator('html').getAttribute('lang'), phone ? 'zh-CN' : 'en');
  await shot(page, mode + '-login');
  await click('#forgot');
  await page.locator('#verification').waitFor();
  await shot(page, mode + '-reset');
  await click('#switch-auth');
  await click('#switch-auth');
  await page.locator('#verification').waitFor();
  await shot(page, mode + '-register');
  await fill('#credentials [name=username]', id.username);
  await fill('#credentials [name=email]', id.email);
  await submit('#send-code', 'registration-codes', 202);
  await fill('#credentials [name=code]', await waitForCode(id.email));
  await fill('#credentials [name=password]', id.password);
  await fill('#credentials [name=confirmation]', id.password);
  await submit('#submit-auth', 'accounts', 201);
  await page.locator('#notes.empty-library').waitFor();
  assert.equal((await user.session()).username, id.username);
  await shot(page, mode + '-empty');
  pass(mode + ' registration, English code delivery and automatic sign-in');
}

async function updateProfile(test) {
  const {page, click, submit, fill, id, user} = test;
  await click('#account-link');
  await click('#edit-profile');
  await fill('#edit-details [name=displayName]', 'Rowan');
  await fill('#edit-details [name=bio]', 'Field recordings and short stories.');
  await submit('#edit-details [type=submit]', 'profile', 204);
  await page.locator('#member-name').filter({hasText: 'Rowan'}).waitFor();
  await shot(page, 'desktop-en-profile');
  await fill('#password-form [name=currentPassword]', id.password);
  id.password = randomBytes(16).toString('hex');
  await fill('#password-form [name=password]', id.password);
  await fill('#password-form [name=confirmation]', id.password);
  await submit('#password-form [type=submit]', 'profile/password', 204);
  await Promise.all([page.waitForEvent('load'), click('#logout')]);
  await page.locator('#credentials').waitFor();
  await fill('#credentials [name=username]', id.email);
  await fill('#credentials [name=password]', id.password);
  await submit('#submit-auth', 'login', 204);
  await page.locator('#account-link').waitFor();
  assert.equal((await user.session()).username, id.username);
  assert.equal((await user.api('profile')).displayName, 'Rowan');
  await click('#notes-link');
  pass('Profile, password change, logout and sign-in with updated credentials');
}

// Generate a reproducible travel ticket in a blank canvas so no private file is uploaded.
async function ticket(page) {
  const bytes = await page.evaluate(() => {
    const box = document.createElement('canvas');
    box.width = 1120;
    box.height = 640;
    const art = box.getContext('2d');
    art.fillStyle = '#16433e';
    art.fillRect(0, 0, box.width, box.height);
    art.fillStyle = '#fff4df';
    art.fillRect(40, 40, 1040, 560);
    art.fillStyle = '#894733';
    art.font = 'bold 46px sans-serif';
    art.fillText('SOUTHBOUND EXPRESS', 90, 150);
    art.fillStyle = '#16433e';
    art.font = 'bold 94px Georgia, serif';
    art.fillText('Seaside to Harbor', 90, 300);
    art.font = '48px sans-serif';
    art.fillText('Board at Platform 7', 90, 420);
    art.fillText('海港站   车厢 12', 90, 520);
    return box.toDataURL().split(',')[1];
  });
  return {name: 'ticket.png', mimeType: 'image/png', buffer: Buffer.from(bytes, 'base64')};
}

async function add(test, title, content, image = null) {
  const {page, click, fill, submit} = test;
  await page.locator('#new-note:visible, #mobile-create:visible').first().click();
  await fill('#editor [name=title]', title);
  await fill('#editor [name=content]', content);
  if (image) {
    await page.locator('#photo-file').setInputFiles(image);
    await page.locator('#photo-draft img').waitFor();
    await shot(page, 'desktop-en-photo-editor');
  }
  const result = await submit('#save', 'memories', 201);
  await card(page, title).waitFor();
  return result;
}
function card(page, title) {
  return page.locator('.collection-card').filter({hasText: title});
}

async function editAndDelete(test) {
  const {page, click, fill, submit, user} = test;
  const {id, editRevision} = await add(test, '临时记录', '周二上午看展。');
  await card(page, '临时记录').click();
  await click('#edit-note');
  await fill('#editor [name=title]', '改到周三');
  await fill('#editor [name=content]', '周三上午去看展。');
  await shot(page, 'mobile-zh-editor');
  const updated = await submit('#save', 'memories/' + id + '?revision=' + editRevision, 200);
  await card(page, '改到周三').click();
  assert.equal(await page.locator('#reader-body').innerText(), '周三上午去看展。');
  await shot(page, 'mobile-zh-reader');
  await click('#delete-note');
  await shot(page, 'mobile-zh-confirm-delete');
  await submit('#confirm-delete', 'memories/' + id + '?revision=' + updated.editRevision, 204);
  await user.api('memories/' + id, 'GET', undefined, 404);
  await page.locator('#notes.empty-library').waitFor();
  await click('#account-link');
  await page.locator('#edit-profile').waitFor();
  await shot(page, 'mobile-zh-profile');
  await click('#notes-link');
  pass('Mobile Chinese create, edit, reopen, delete and profile');
}

async function library(test, other) {
  const {page, click, user, fill} = test;
  const entry = await add(test, 'Orchard picnic', 'Our orchard picnic begins at 3 pm.');
  await add(test, '海边速写', '周六带上速写本，去灯塔看日落。');
  const image = await ticket(page);
  await click('#new-note');
  await page.locator('#composer[open] .photo-picker').waitFor();
  for (const kind of ['paste', 'drop']) {
    await page.evaluate(({kind, data}) => {
      const file = new File([Uint8Array.from(atob(data), char => char.charCodeAt(0))], 'test.png', {type: 'image/png'});
      const transfer = new DataTransfer();
      transfer.items.add(file);
      const event = kind === 'paste'
        ? new ClipboardEvent('paste', {clipboardData: transfer, bubbles: true})
        : new DragEvent('drop', {dataTransfer: transfer, bubbles: true});
      document.querySelector('.photo-picker').dispatchEvent(event);
    }, {kind, data: image.buffer.toString('base64')});
    await page.locator('#photo-draft img').evaluate(img => img.decode());
    await click('#photo-draft .attachment-controls button:last-child');
    assert.equal(await page.locator('#photo-draft img').count(), 0);
  }
  await click('#cancel');
  pass('Synthetic clipboard and drop events, image preview and discard');
  const photo = await add(test, 'Train ticket', 'Take the southbound train to Harbor.', image);
  await user.ready([entry.id, photo.id]);
  const usage = await user.api('profile/storage');
  assert.equal(usage.imageCount, 1);
  assert.equal(usage.usedBytes, image.buffer.length);
  assert.equal((await other.user.api('profile/storage')).usedBytes, 0);
  pass('Attachment usage matches original bytes and excludes the other account');
  const analyzed = await user.api('memories/' + photo.id);
  assert.equal(analyzed.analysisStatus, 'ready');
  assert.match(analyzed.recognizedText, /Platform/i, 'OCR should recognize the printed English text');
  assert.ok((await user.api('memories/browse?q=Platform')).notes.some(n => n.id === photo.id));
  pass('Background OCR and search on printed text absent from the title and body');
  await page.reload();
  await card(page, 'Train ticket').waitFor();
  await shot(page, 'desktop-en-collection');
  await card(page, 'Train ticket').click();
  await page.locator('#reader-media img').evaluate(img => img.decode());
  const original = base + 'memories/' + photo.id + '/attachments/' + analyzed.attachments[0].id;
  assert.equal(await page.locator('#reader-media a.original-photo').evaluate(a => a.href), original);
  const file = await user.http.get(original);
  assert.equal(file.status(), 200);
  assert.ok((await file.body()).equals(image.buffer), 'Original file must be preserved');
  await shot(page, 'desktop-en-photo');
  await click('#close-reader');
  await other.user.api('memories/' + photo.id + '/image', 'GET', undefined, 404);
  await other.user.api('memories/' + entry.id, 'GET', undefined, 404);
  pass('File input, original PNG bytes, note and image account isolation');
  await fill('#library-search', '灯塔');
  await page.waitForFunction(() => document.querySelectorAll('.collection-card').length === 1);
  await card(page, '海边速写').waitFor();
  await fill('#library-search', '');
  await page.waitForFunction(() => document.querySelectorAll('.collection-card').length === 3);
  await click('#filter-photos');
  await page.waitForFunction(() => document.querySelectorAll('.collection-card').length === 1);
  await card(page, 'Train ticket').waitFor();
  await click('#filter-text');
  await page.waitForFunction(() => document.querySelectorAll('.collection-card').length === 2);
  await click('#filter-all');
  await page.waitForFunction(() => document.querySelectorAll('.collection-card').length === 3);
  await click('#view-list');
  await shot(page, 'desktop-en-list');
  await click('#view-grid');
  await card(page, 'Orchard picnic').click();
  await shot(page, 'desktop-en-note');
  await click('#close-reader');
  await click('#language');
  await page.reload();
  await card(page, 'Train ticket').waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN');
  await shot(page, 'desktop-zh-collection');
  await page.setViewportSize(mobile);
  await shot(page, 'mobile-zh-collection');
  await page.setViewportSize({width: 320, height: 740});
  await shot(page, 'small-zh-collection');
  await page.setViewportSize(desktop);
  await click('#language');
  pass('Chinese content search, views, filters, language persistence and 320px layout');
  return entry;
}

async function corrections(test, other, entry) {
  const {page, user, click, submit, fill} = test;
  const top = '#ask-history article:first-child ';
  const question = 'When does the orchard picnic begin?';
  const written = 'The orchard picnic starts at 3 pm.';
  const ask = async () => {
    await fill('#ask-question', question);
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url() === base + 'assistant/stream'),
      click('#ask-form [type=submit]')
    ]);
    assert.equal(response.status(), 200);
    const events = (await response.text()).trim().split('\n').map(line => JSON.parse(line));
    const event = events.find(e => e.event === 'result');
    assert.ok(event, 'Expected a final result from the real assistant');
    await page.locator('#ask-form[aria-busy=false]').waitFor({timeout: 120000});
    const id = response.headers()['x-memora-trace'];
    assert.ok(id, 'Missing server correlation ID');
    assert.equal(response.headers()['x-memora-tracing'], undefined);
    assert.equal(await page.locator('.trace-link, a[href*="memora-trace"], a[href*=":13000"]').count(), 0);
    const history = await page.locator('#ask-history').innerText();
    assert.ok(!history.includes(id));
    assert.doesNotMatch(history, /View trace|查看耗时|Grafana/i);
    return event.data;
  };
  await click('#ask-link');
  await page.locator('#ask-question').waitFor();
  await shot(page, 'desktop-en-ask');
  const result = await ask();
  assert.ok(result.findings.some(f => f.source.id === entry.id), 'Expected a real citation');
  await page.locator(top + '.answer-source').filter({hasText: entry.title}).click();
  await page.locator('#source-dialog h2').filter({hasText: entry.title}).waitFor();
  assert.ok((await page.locator('#source-dialog').innerText()).includes(entry.content));
  await shot(page, 'desktop-en-citation');
  await page.keyboard.press('Escape');
  await click(top + '.feedback-edit');
  await page.locator('#feedback-answer').waitFor();
  await click('#feedback-sources .feedback-remove[aria-label*="Orchard"]');
  await fill('#feedback-search', 'Orchard');
  await click('#feedback-suggestions .feedback-add[aria-label*="Orchard"]');
  await fill('#feedback-answer', written);
  await click('#feedback-more summary');
  await fill('#feedback-reason', 'Use the picnic note.');
  await shot(page, 'desktop-en-correction');
  const record = await submit('#feedback-save', path, 200);
  assert.equal(record.answer, written);
  await page.locator('#feedback-dialog').waitFor({state: 'hidden'});
  await click('#clear-answers');
  assert.equal(await page.locator('#ask-history article').count(), 0);
  await page.reload();
  const next = await ask();
  assert.equal(next.correction?.id, record.id);
  assert.ok(next.findings.some(f => f.source.id === entry.id), 'Correction must retain the source');
  await page.locator(top + '.feedback-provenance').filter({hasText: written}).waitFor();
  await shot(page, 'desktop-en-recalled');
  await click('#language');
  await page.setViewportSize(mobile);
  await page.locator(top + '.answer-source').scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await shot(page, 'mobile-zh-recalled');
  await click('#feedback-history');
  await page.locator('.feedback-record').waitFor();
  await shot(page, 'mobile-zh-history');
  await click('.feedback-record .feedback-edit');
  await shot(page, 'mobile-zh-correction');
  await click('#feedback-close');
  pass('Stream, source preview, source replacement, correction, clear, reload, provenance and history');

  const route = path + '/' + record.id;
  const foreign = other.user;
  const update = {question, answer: written, sourceIds: [entry.id], kind: 'correction'};
  assert.deepEqual(await foreign.api(path), []);
  assert.deepEqual(await foreign.api(path + '/notes?q=orchard'), []);
  await foreign.api(route, 'GET', undefined, 404);
  await foreign.api(route + '?revision=' + record.revision, 'DELETE', undefined, 404);
  await foreign.api(path, 'POST', update, 409);
  assert.equal((await user.http.post(base + path, {data: update})).status(), 403);
  assert.equal((await user.api(route)).answer, written);
  await user.api(path, 'POST', {...update, answer: 'Another tab'}, 409);
  const saved = await user.api(route, 'PUT', {...update, revision: record.revision});
  await user.api(route + '?revision=' + record.revision, 'DELETE', undefined, 409);
  assert.equal(saved.revision, record.revision + 1);
  await user.api(route, 'PUT', {...update, revision: record.revision}, 409);
  pass('An earlier editor cannot overwrite a newer correction revision');
  pass('Account-scoped history, source lookup and correction records plus CSRF protection');

  await user.api('memories/' + entry.id, 'PUT', {title: entry.title, content: 'Our orchard picnic begins at 5 pm.'});
  await user.ready([entry.id]);
  assert.equal((await user.api(route)).stale, true);
  await user.api(route, 'PUT', {...update, revision: saved.revision,
    sourceVersions: {[entry.id]: record.sources.find(n => n.id === entry.id).revision}}, 409);
  const afterEdit = await user.ask(question, 'en');
  assert.ok(!afterEdit.correction, 'Stale correction after edit');
  assert.ok(afterEdit.findings.every(f => !f.text.includes('3 pm')), 'Stale quote after edit');
  await click('#feedback-history');
  await page.locator('.feedback-record .feedback-notice').waitFor();
  await click('.feedback-record .feedback-delete');
  await submit('.feedback-record .feedback-confirm', route + '?revision=' + saved.revision, 204);
  assert.deepEqual(await user.api(path), []);
  await click('#feedback-close');
  pass('Note edits invalidate corrections and old answers. History supports deletion.');
  const toDelete = await user.api(path, 'POST', {...update, answer: '5 pm'});
  await user.api('memories/' + entry.id, 'DELETE', undefined, 204);
  const expired = await user.api(path + '/' + toDelete.id);
  assert.equal(expired.stale, true);
  assert.deepEqual(expired.sources, []);
  assert.ok(!(await user.ask(question, 'en')).correction);
  pass('Deleted sources invalidate reuse and disappear from correction metadata');
}

async function browseBeyondFirstPage(test, other) {
  const {page, click, fill, user} = test;
  const oldest = 'Field log 01';
  for (let i = 1; i <= 22; i++) {
    await user.api('memories', 'POST', {
      title: 'Field log ' + String(i).padStart(2, '0'),
      content: i === 1 ? 'Sundial 38%_complete' : 'Walk ' + i
    }, 201);
  }
  await page.reload();
  await page.locator('#more-notes').waitFor();
  assert.equal(await page.locator('.collection-card').count(), 20);
  await click('#more-notes');
  await card(page, oldest).waitFor();
  assert.equal(await page.locator('.collection-card').count(), 22);
  await fill('#library-search', '%_');
  await page.waitForFunction(() => document.querySelectorAll('.collection-card').length === 1);
  await card(page, oldest).waitFor();
  await shot(page, 'mobile-zh-search');
  assert.equal((await other.user.api('memories/browse?q=Sundial')).notes.length, 0);
  pass('Pagination, literal search beyond the first page and owner isolation');
}

async function resetPassword(test) {
  const {id, page, user, fill, click, submit} = test;
  await Promise.all([page.waitForEvent('load'), click('#logout')]);
  await click('#forgot');
  await fill('#credentials [name=email]', id.email);
  await submit('#send-code', 'reset-codes', 202);
  const code = await waitForCode(id.email, 'Reset your Memora password');
  const password = randomBytes(16).toString('hex');
  await fill('#credentials [name=code]', code);
  await fill('#credentials [name=password]', password);
  await fill('#credentials [name=confirmation]', password);
  await submit('#submit-auth', 'password-reset', 204);
  await page.locator('#login-name').waitFor();
  await fill('#credentials [name=password]', password);
  await submit('#submit-auth', 'login', 204);
  await page.locator('#account-link').waitFor();
  assert.equal((await user.session()).username, id.username);
  pass('Email reset, retained username and sign-in after reset');
}

async function preferences(test, other) {
  const {page, user, click, submit} = test;
  await click('#account-link');
  const select = page.locator('#default-answer-language');
  await select.waitFor();
  assert.equal((await user.api('profile/preferences')).answerLanguage, 'auto');
  await select.selectOption('zh');
  await submit('#save-answer-language', 'profile/preferences', 200);
  await click('#ask-link');
  assert.equal(await page.locator('#answer-language').inputValue(), 'zh');
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#answer-language')?.value === 'zh');
  assert.equal((await other.user.api('profile/preferences')).answerLanguage, 'auto');
  await user.api('profile/preferences', 'PUT', {answerLanguage: 'invalid'}, 400);
  await click('#account-link');
  await select.selectOption('auto');
  await submit('#save-answer-language', 'profile/preferences', 200);
  await click('#notes-link');
  pass('Per-account answer language, independent UI locale, saved after reload');
}

async function importText(test) {
  const {page, user, click, submit} = test;
  await page.locator('#new-note:visible, #mobile-create:visible').first().click();
  const contents = '## Field notes\n今天下雨了。\nKeep a waterproof cover.';
  const picker = page.locator('#import-text');
  await picker.setInputFiles({name: 'Invalid.txt', mimeType: 'text/plain', buffer: Buffer.alloc(10001, 'a')});
  await page.locator('#status').filter({hasText: '10,000'}).waitFor();
  assert.equal(await page.locator('#editor [name=content]').inputValue(), '');
  await picker.setInputFiles({name: 'Rain journal.md', mimeType: 'text/markdown', buffer: Buffer.from(contents)});
  await page.waitForFunction(() => document.querySelector('#editor [name=content]').value.includes('waterproof'));
  assert.match(await page.locator('#editor [name=title]').inputValue(), /Rain journal/);
  await shot(page, 'mobile-zh-import');
  await picker.setInputFiles({name: 'Another.txt', mimeType: 'text/plain', buffer: Buffer.from('Issue 2')});
  await page.locator('#status').filter({hasText: /.+/}).waitFor();
  assert.equal(await page.locator('#editor [name=content]').inputValue(), contents, 'Protect the active draft');
  const imported = await submit('#save', 'memories', 201);
  assert.equal(imported.content, contents);
  await card(page, 'Rain journal').click();
  assert.equal(await page.locator('#reader-body').textContent(), contents);
  await click('#close-reader');
  await user.api('memories/' + imported.id, 'DELETE', undefined, 204);
  await page.reload();
  await page.locator('#notes.empty-library').waitFor();
  pass('Mobile UTF-8 Markdown import and preserved multilingual text');
}

async function main() {
  console.log('Artifacts in', output);
  const browser = await chromium.launch({channel: 'chrome', headless: true});
  let first, second;
  try {
    first = await open(browser, false);
    second = await open(browser, true);
    await register(first, false);
    await updateProfile(first);
    await register(second, true);
    await editAndDelete(second);
    await importText(second);
    await preferences(first, second);
    const entry = await library(first, second);
    await corrections(first, second, entry);
    await browseBeyondFirstPage(second, first);
    await resetPassword(first);
    assert.deepEqual(errors, []);
    if (process.env.QA_AXE === '1') assert.deepEqual(Object.values(accessibility).flat(), [], 'Check accessibility.json for details');
    pass('No unhandled page errors, broken assets or server errors');
  } catch (e) {
    for (const test of [first, second]) {
      if (test) await shot(test.page, test === first ? 'failure-desktop' : 'failure-phone').catch(() => {});
    }
    throw e;
  } finally {
    writeFileSync(join(output, 'summary.json'), JSON.stringify({chrome: browser.version(), passes, errors}, null, 2));
    await browser.close();
  }
}
main().catch(error => {console.error(error); process.exitCode = 1;});
