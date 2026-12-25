// Render the signed-in React client with fictional responses and the licensed tour photos.
'use strict';
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { chromium } = require('playwright-core');
const origin = 'http://127.0.0.1:18150';
const output = process.env.QA_OUTPUT;
const images = ['fuji', 'street', 'sushi', 'coffee'];
async function check(browser, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 928 },
    isMobile: mobile,
    hasTouch: mobile,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  const errors = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => errors.push(e.message));
  const t = (en, zh) => (mobile ? zh : en);
  const content = t(
    'We made it up to Chureito Pagoda just before sunset. The cherry blossoms were still in bloom, and for a few minutes the sky turned pink.',
    '日落前刚好走到忠灵塔。樱花还开着，天空有几分钟变成了粉色。',
  );
  const question = t('Where was that photo of Mount Fuji taken?', '那张富士山的照片，是在哪儿拍的？');
  const location = t('Chureito Pagoda in Fujiyoshida, Japan.', '在日本富士吉田市的忠灵塔附近。');
  const time = t('April 16, just before sunset.', '4 月 16 日，日落前。');
  const planned = t('Photograph Mount Fuji at Chureito Pagoda before sunset.', '日落前在忠灵塔拍富士山。');
  const first = {
    id: 10,
    title: t('Japan in April', '四月的日本'),
    content,
    revision: 2,
    createdAt: '2026-04-16T12:00:00Z',
    attachments: images.map((name, i) => ({
      kind: 'image',
      name: name + '.jpg',
      analysisStatus: 'ready',
      id: 50 + i,
      cover: i === 0,
    })),
  };
  const second = {
    id: 11,
    title: t('Japan itinerary', '日本旅行计划'),
    content: t('Three days around Tokyo and Mount Fuji.', '东京和富士山周边的三日行程。'),
    revision: 3,
    createdAt: '2026-04-10T12:00:00Z',
    attachments: [{ id: 60, kind: 'pdf', name: 'Japan.pdf', analysisStatus: 'ready' }],
  };
  function finding(note, position, text, quote) {
    const file = note.attachments[0];
    return {
      text,
      source: {
        id: note.id,
        title: note.title,
        quote,
        origin: {
          kind: file.kind,
          attachmentId: file.id,
          name: file.name,
          ordinal: position - 1,
          position,
        },
      },
    };
  }
  const reply = {
    status: 'answered',
    sourceVersions: { 10: 2, 11: 3 },
    findings: [finding(first, 1, location, location), finding(second, 2, time, planned)],
  };
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== origin) return route.abort();
    if (u.pathname === '/' || u.pathname === '/styles.css' || u.pathname.startsWith('/assets/'))
      return route.continue();
    const path = u.pathname.slice('/api/v1/'.length);
    const respond = (json) => route.fulfill({ json });
    if (path === 'session') return respond({ username: 'Riley', csrfToken: 'fixture' });
    if (path === 'profile/preferences') return respond({ answerLanguage: 'auto' });
    if (path === 'memories/browse') return respond({ notes: [], more: false });
    if (path === 'connectors' && route.request().method() === 'GET') return respond([]);
    if (path === 'reminders' || path === 'purposes') return respond([]);
    if (path === 'imports/latest') return route.fulfill({ status: 204 });
    if (path === 'assistant/stream')
      return route.fulfill({
        contentType: 'application/x-ndjson',
        body: JSON.stringify({ event: 'result', data: reply }) + '\n',
      });
    if (path === 'memories/10') return respond(first);
    if (path === 'memories/11') return respond(second);
    if (path === 'memories/11/attachments/60/segments')
      return respond(['Tokyo', planned, 'Ueno'].map((text, i) => ({ position: i + 1, ordinal: i, text })));
    const photo = path.match(/^memories\/10\/attachments\/5([0-3])(.*)$/);
    if (photo)
      return photo[2] === '/segments'
        ? respond(photo[1] === '0' ? [{ ordinal: 0, position: 1, text: location }] : [])
        : route.fulfill({
            path: join(__dirname, '../../web/showcase/photos', images[Number(photo[1])] + '.webp'),
          });
    errors.push(path);
    return route.abort();
  });
  const click = (s) => page.locator(s).first().click();
  const shot = async (name) => {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].filter((i) => i.offsetWidth).map((i) => i.decode()));
    });
    assert.ok(
      await page.evaluate(() =>
        [document.documentElement, ...document.querySelectorAll('dialog[open]')].every(
          (el) => el.scrollWidth <= el.clientWidth + 1,
        ),
      ),
    );
    if (output) await page.screenshot({ path: join(output, name + '.png') });
  };
  await page.goto(origin + '/#ask');
  await page.locator('#ask-question').waitFor();
  if (mobile) await click('#language');
  await page.fill('#ask-question', question);
  await click('#ask-form [type=submit]');
  await page.locator('.answer-source').nth(1).waitFor();
  if (mobile) {
    assert.equal(await page.locator('#source-dialog').count(), 0);
    await shot('reader-question');
    await click('.answer-source');
  }
  await page.locator('.original-photo').waitFor();
  await shot(mobile ? 'reader-mobile' : 'reader-desktop');
  await click('.original-photo');
  await page.locator('.image-lightbox[open]').waitFor();
  await page.locator('.lightbox-actions button').last().click();
  await page.locator('.image-lightbox img[alt="street.jpg"]').waitFor();
  await click('.image-lightbox .close-panel');
  if (mobile) await click('#source-dialog .close-panel');
  await page.locator('.answer-source').nth(1).click();
  await page.locator('.segment[data-cited=true] mark').filter({ hasText: planned }).waitFor();
  await shot(mobile ? 'reader-pdf' : 'reader-document');
  await click('.page-strip button');
  assert.equal(await page.locator('.segment p').innerText(), 'Tokyo');
  assert.deepEqual(errors, []);
  await page.close();
  console.log(
    'PASS ' + (mobile ? 'mobile' : 'desktop') + ' inline evidence, gallery, page navigation and layout',
  );
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    await Promise.all([check(browser, true), check(browser, false)]);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
