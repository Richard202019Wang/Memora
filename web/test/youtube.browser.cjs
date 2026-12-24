// Test the bundled app against synthetic accounts without a Google session or network.
const assert = require('node:assert/strict');
const path = require('node:path');
const { createRequire } = require('node:module');
const { chromium } = createRequire(path.resolve(__dirname, '../../connectors/package.json'))(
  'playwright-core',
);
const app = require('esbuild').buildSync({
  entryPoints: [path.resolve(__dirname, '../src/main.tsx')],
  bundle: true,
  write: false,
  define: { 'process.env.NODE_ENV': '"production"' },
}).outputFiles[0].text;
const root = path.resolve(__dirname, '../../memora-server/src/main/resources/static');
const origin = 'http://127.0.0.1:8080';
const videos = [
  {
    id: 'abcdefghijk',
    title: 'A winter walk through Kyoto',
    author: 'Field Journal',
    description: 'A morning in the hills of northern Kyoto.',
  },
  {
    id: 'aBcDeFgHiJK',
    title: 'Coffee at home',
    author: 'The Slow Cup',
    description: '手冲咖啡 · A simple pour-over recipe.',
  },
  {
    id: '0123456789_',
    title: 'How to photograph the night sky',
    author: 'After Dark',
    description: 'Camera settings for a clear winter night.',
  },
];
async function run(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(5000);
  let connected = false,
    selected = null,
    minutes = 30,
    network = false;
  await page.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      name = url.pathname;
    if (url.origin !== 'http://127.0.0.1:8080') {
      errors.push('external request');
      return route.abort();
    }
    const json = (data) => route.fulfill({ json: data });
    if (name === '/assets/memora.js') return route.fulfill({ contentType: 'text/javascript', body: app });
    if (!name.startsWith('/api/'))
      return route.fulfill({ path: path.join(root, name === '/' ? 'index.html' : name) });
    if (name === '/api/v1/session')
      return json({ username: 'fixture', csrfToken: 'test', providers: {} });
    if (name === '/api/v1/profile/preferences') return json({ answerLanguage: 'auto' });
    if (name === '/api/v1/memories/browse') return json({ notes: [], more: false });
    if (name.startsWith('/api/v1/youtube')) {
      if (req.method() !== 'GET') assert.equal(req.headers()['x-csrf-token'], 'test');
      if (req.method() === 'DELETE') {
        connected = false;
        return json({ revoked: true });
      }
      if (req.method() === 'PUT') {
        ({ playlist: selected, minutes } = req.postDataJSON());
        return route.fulfill({ status: 200 });
      }
      if (req.method() === 'POST') return route.fulfill({ status: 200 });
      const filtered = selected
        ? videos.filter((v) => JSON.stringify(v).includes(url.searchParams.get('q')))
        : [];
      return json({
        configured: true,
        connected,
        playlists: [{ id: 'PLmine', title: 'Weekend ideas' }],
        selected,
        minutes,
        syncing: false,
        synced: '2026-12-06T12:00:00Z',
        problem: network ? 'network' : '',
        activity: {
          nextSync: '2027-01-06T13:00:00Z', retrying: network,
          history: [
            {at:'2026-12-06T12:00:00Z',trigger:'automatic',outcome:network?'network':'complete',count:3,failed:0},
            {at:'2026-12-05T12:00:00Z',trigger:'restore',outcome:'complete',count:3,failed:0},
            {at:'2026-12-04T12:00:00Z',trigger:'manual',outcome:'complete',count:3,failed:0},
          ],
        },
        unavailable: 0,
        total: selected ? 3 : 0,
        matches: filtered.length,
        videos: filtered,
      });
    }
    return json([]);
  });
  async function check(width, name) {
    await page.setViewportSize({ width, height: 920 });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    if (process.env.MEMORA_PREVIEWS)
      await page.screenshot({
        path: path.join(process.env.MEMORA_PREVIEWS, name + '.png'),
        fullPage: true,
      });
  }
  await page.goto(origin + '/#connections');
  await page.click('.yt-entry');
  await page.waitForSelector('.yt-consent');
  assert.ok(await page.isDisabled('#youtube .sync-button'));
  await page.check('.yt-consent input');
  assert.ok(await page.isEnabled('#youtube .sync-button'));
  await check(1040, 'connect');
  connected = true;
  await page.reload();
  await page.selectOption('.yt-controls select >> nth=0', 'PLmine');
  await page.selectOption('.yt-controls select >> nth=1', '60');
  await page.click('#youtube .sync-button');
  await page.waitForSelector('.yt-list a');
  assert.equal(minutes, 60);
  assert.equal(await page.locator('.yt-list a').count(), 3);
  assert.equal(
    await page.locator('.yt-list a').first().getAttribute('href'),
    'https://www.youtube.com/watch?v=abcdefghijk',
  );
  assert.match(await page.innerText('.sync-log'), /Scheduled/);
  assert.equal(await page.locator('.sync-log li').count(), 2);
  await page.click('.sync-log-title button');
  assert.equal(await page.locator('.sync-log li').count(), 3);
  await page.click('.sync-log-title button');
  await check(1152, 'playlist');
  await check(320, 'small');
  await page.evaluate(() => localStorage.setItem('memora.language', 'zh'));
  await page.reload();
  await page.waitForSelector('.yt-list a');
  assert.match(await page.innerText('.sync-log'), /定时同步/);
  await check(390, 'mobile');
  network = true;
  await page.reload();
  await page.waitForSelector('.yt-list a');
  assert.match(await page.innerText('.sync-log'), /下次重试/);
  assert.match(await page.innerText('.sync-log'), /网络或服务中断/);
  await check(320, 'retry');
  await page.fill('.yt-list input', '咖啡');
  await page.waitForFunction(() => document.querySelectorAll('.yt-list a').length === 1);
  page.once('dialog', (d) => d.accept());
  await page.click('.yt-disconnect');
  await page.waitForSelector('.yt-consent');
  assert.equal(connected, false);
  assert.deepEqual(errors, []);
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    await run(await browser.newPage({ reducedMotion: 'reduce' }));
    console.log('YouTube browser tests passed.');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
