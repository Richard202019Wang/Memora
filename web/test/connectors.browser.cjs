// Optional browser check. Requires npm ci in web and connectors and a local Chrome.
// No server, profile, network service or personal data is used.
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const path = require('node:path');
const { chromium } = createRequire(path.resolve(__dirname, '../../connectors/package.json'))(
  'playwright-core',
);
const { buildSync } = require('esbuild');

const root = path.resolve(__dirname, '../../memora-server/src/main/resources/static');
const origin = 'http://memora.test';
const api = '/api/v1/';
const code = 'a'.repeat(32);
const now = new Date().toISOString();
const account = { username: 'fixture', displayName: 'Evelyn', mailMode: 'disabled', noteCount: 1 };
const note = {
  id: 111,
  title: 'A weekend by the lake',
  content: 'Walk along the trail by the water.',
  createdAt: now,
  purpose: 'idea',
  organized: true,
  source: {
    provider: 'rednote',
    kind: 'post',
    url: 'https://www.rednote.com/explore/1234567890abcdef01234567',
    author: 'River',
  },
};
const providers = ['rednote', 'bookmarks', 'github'].map((provider) => ({
  provider,
  name: provider,
  connected: false,
  status: 'disconnected',
  intervalMinutes: 0,
  imported: 0,
  images: 0,
  expected: null,
  scanned: 0,
  failed: 0,
  lastSync: null,
  lastSeen: null,
}));
const app = buildSync({
  entryPoints: [path.resolve(__dirname, '../src/main.tsx')],
  write: false,
  bundle: true,
  define: { 'process.env.NODE_ENV': '"production"' },
}).outputFiles[0].text;

async function run(page) {
  const errors = [];
  page.on('pageerror', (e) => {
    console.error(e.message);
    errors.push(e.message);
  });
  let filter;
  let place;
  const onlineQueries = [];
  let providerName = 'Photon';
  let proposed = true;
  let exampleMap = false,
    allowTiles = false,
    tileRequests = 0;
  const examples = [
    ['Museum day', 'The art gallery', 43.654, -79.393],
    ['Bread and pastry', 'Bakery on Dundas', 43.655, -79.395],
    ['Bookstores', 'Library', 45.423, -75.699],
    ['Walk by the water', 'Pier', 45.49, -73.545],
    ['Weekend hike', 'Trailhead', 44.232, -76.49],
  ].map(([title, label, latitude, longitude], i) => ({
    id: i + 9,
    memoryId: i + 20,
    title,
    label,
    latitude,
    longitude,
    provider: i % 2 ? 'rednote' : null,
  }));
  const shot = async (name) => {
    if (process.env.MEMORA_PREVIEWS)
      await page.screenshot({
        path: path.join(process.env.MEMORA_PREVIEWS, name + '.png'),
        fullPage: !name.endsWith('phone'),
      });
  };
  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === 'https://tile.openstreetmap.org' && allowTiles) {
      tileRequests++;
      assert.match(url.pathname, /^[/][0-9]+[/][0-9]+[/][0-9]+[.]png$/);
      assert.ok(!url.search);
      return route.fulfill({
        contentType: 'image/png',
        body: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
          'base64',
        ),
      });
    }
    if (url.origin !== origin) {
      errors.push('Unexpected external request');
      return route.abort();
    }
    if (url.pathname === '/assets/memora.js')
      return route.fulfill({ contentType: 'text/javascript', body: app });
    if (/^\/assets\/maplibre-gl[.](js|css)$/.test(url.pathname)) {
      const file = path.resolve(
        __dirname,
        '../node_modules/maplibre-gl/dist',
        path.basename(url.pathname),
      );
      return route.fulfill({ path: file });
    }
    if (!url.pathname.startsWith(api)) {
      const file = path.join(root, url.pathname === '/' ? 'index.html' : url.pathname);
      if (!file.startsWith(root + path.sep)) return route.abort();
      return route.fulfill({ path: file });
    }
    const respond = (json) => route.fulfill({ json });
    const key = url.pathname.slice(api.length);
    if (req.method() !== 'GET') assert.equal(req.headers()['x-csrf-token'], 'fixture');
    if (key === 'session') return respond({ ...account, csrfToken: 'fixture' });
    if (key === 'connectors') return respond(providers);
    if (key.startsWith('connectors/')) {
      const [, id, action] = key.split('/');
      const item = providers.find((p) => p.provider === id);
      assert.ok(item);
      if (action === 'pair')
        return respond({ code, expiresAt: new Date(Date.now() + 600000).toISOString() });
      if (action === 'sync') item.status = 'queued';
      if (req.method() === 'PUT') item.intervalMinutes = req.postDataJSON().intervalMinutes;
      if (req.method() === 'DELETE')
        Object.assign(item, { connected: false, status: 'disconnected', intervalMinutes: 0 });
      return route.fulfill({ status: 204 });
    }
    if (key === 'profile') return respond(account);
    if (key === 'profile/storage')
      return respond({ imageCount: 10, usedBytes: 510000, quotaBytes: 200000000 });
    if (key === 'profile/preferences') return respond({ answerLanguage: 'auto' });
    if (key === 'imports/latest') return route.fulfill({ status: 204 });
    if (key === 'memories/browse') {
      filter = url.searchParams.get('source');
      return respond({
        notes: filter && !['rednote', 'imported'].includes(filter) ? [] : [note],
        more: false,
      });
    }
    if (key === 'memories/111') return respond(note);
    if (key === 'memories/111/place' || key === 'memories/111/place/1') {
      if (req.method() === 'POST' || req.method() === 'PUT') {
        place = {
          id: 1,
          memoryId: note.id,
          provider: 'rednote',
          title: note.title,
          ...req.postDataJSON(),
        };
        if (place.suggestionId) proposed = false;
      } else if (req.method() === 'DELETE') place = undefined;
      return route.fulfill({ status: 204 });
    }
    if (key === 'places/online') {
      if (req.method() === 'GET') return respond({ provider: providerName });
      assert.equal(req.method(), 'POST');
      assert.equal(url.search, '');
      const data = req.postDataJSON();
      assert.deepEqual(Object.keys(data), ['label', 'provider']);
      assert.equal(data.provider, providerName);
      onlineQueries.push(data.label);
      if (data.label === 'Limit')
        return route.fulfill({ status: 429, headers: { 'Retry-After': '5' } });
      if (data.label === 'Unavailable') return route.fulfill({ status: 502 });
      return respond(
        ['North', 'South'].map((dir, i) => ({
          label: 'Lakeside café',
          area: '22 Garden Avenue, ' + dir,
          city: false,
          approximate: false,
          latitude: 45.25 + i,
          longitude: -79.125,
        })),
      );
    }
    if (key === 'places/lookup') {
      assert.equal(req.method(), 'POST');
      assert.equal(url.search, '');
      const query = req.postDataJSON().label;
      if (query === 'Lakeview')
        return respond([
          { label: 'Lakeview', area: 'Example County', city: true, latitude: 45.2, longitude: -79.125 },
        ]);
      if (query === '22 Garden Ave')
        return respond(
          ['North', 'South'].map((area, i) => ({
            label: 'Lakeside café',
            area: '22 Garden Avenue, ' + area,
            latitude: 45.25 + i,
            longitude: -79.125,
            city: false,
          })),
        );
      return respond([]);
    }
    if (key === 'places/region') return route.fulfill({ status: 204 });
    if (key === 'places/suggestions')
      return respond(
        proposed
          ? [
              {
                id: 3,
                memoryId: 111,
                title: note.title,
                label: 'Blue Lake',
                context: 'A walk by Blue Lake.',
                matches: [
                  {
                    label: 'Blue Lake',
                    area: 'Ontario, Canada',
                    city: false,
                    latitude: 45.25,
                    longitude: -79.125,
                  },
                ],
              },
            ]
          : [],
      );
    if (key === 'places/nearby') return respond(place ? [{ ...place, meters: 75 }] : []);
    if (key === 'places/ask')
      return respond({
        status: 'answered',
        findings: [
          { text: 'A lakeside walk', source: { id: 111, title: note.title, quote: note.content } },
        ],
      });
    if (key === 'places') {
      assert.equal(url.searchParams.get('includeUnlocated'), 'true');
      return respond(exampleMap ? examples : place ? [place] : []);
    }
    return respond([]);
  });
  page.setDefaultTimeout(10000);
  const el = (selector) => page.locator(selector);
  async function layout(width) {
    await page.setViewportSize({ width, height: 840 });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(
      await page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll('dialog[open], .connection, .organize-bar, .atlas'),
        ].every((e) => e.scrollWidth <= e.clientWidth + 1),
      ),
    );
  }
  const choose = async (value) => {
    const next = page.waitForResponse(
      (res) =>
        res.url().includes('memories/browse?') &&
        new URL(res.url()).searchParams.get('source') === value,
    );
    await page.selectOption('.source-filter select', value);
    await next;
    assert.equal(filter, value);
  };
  await page.goto(origin);
  await el('.empty-library').waitFor();
  assert.equal(filter, 'local');
  await shot('personal');
  await page.click('[data-scope="imported"]');
  await el('.tile').first().waitFor();
  assert.equal(filter, 'imported');
  await shot('collections');
  await layout(320);
  await choose('rednote');
  await page.click('.collection-card');
  assert.equal(await el('.note-origin a').getAttribute('href'), note.source.url);
  await layout(390);
  await page.click('.place-proposals div button:first-child');
  const address = el('.pin-form > fieldset > .address-search input');
  const manual = el('.pin-advanced input');
  await el('.local-results button').click();
  assert.equal(await manual.isVisible(), false);
  assert.equal(await manual.inputValue(), '45.25, -79.125');
  await address.fill('22 Garden Ave');
  assert.equal(await manual.inputValue(), '');
  await address.press('Enter');
  await el('.local-results button').nth(1).waitFor();
  assert.equal(place, undefined);
  await layout(320);
  await layout(390);
  await el('.pin-form').scrollIntoViewIfNeeded();
  if (process.env.MEMORA_PREVIEWS)
    await el('.pin-form').screenshot({
      path: path.join(process.env.MEMORA_PREVIEWS, 'review.png'),
    });
  assert.deepEqual(onlineQueries, []);
  await address.fill('Limit');
  await page.click('.online-lookup');
  await el('.address-search [role=alert]').filter({ hasText: '5 seconds' }).waitFor();
  await address.fill('Unavailable');
  await page.click('.online-lookup');
  await el('.address-search [role=alert]').filter({ hasText: 'unavailable' }).waitFor();
  await address.fill('Lakeside café');
  await page.click('.online-lookup');
  await el('.local-results button').nth(1).waitFor();
  assert.deepEqual(onlineQueries, ['Limit', 'Unavailable', 'Lakeside café']);
  assert.equal(place, undefined);
  assert.equal(await manual.inputValue(), '');
  await el('.local-results button').first().click();
  assert.equal(await address.inputValue(), '22 Garden Avenue, North');
  await el('.place-label').fill('Blue Lake');
  assert.equal(await manual.inputValue(), '45.25, -79.125');
  await shot('address');
  await page.click('.pin-form button[type=submit]');
  await el('.pin-toggle').filter({ hasText: 'Blue Lake' }).waitFor();
  assert.equal(place.longitude, -79.125);
  assert.equal(place.suggestionId, 3);
  assert.equal(place.address, '22 Garden Avenue, North');
  await page.click('#close-reader');
  await page.click('#places-open');
  const filterPlaces = el('.place-list input[type=search]');
  await filterPlaces.fill('Garden Avenue');
  await el('.map-marker').waitFor();
  assert.match(await el('.place-select').innerText(), /Garden Avenue/);
  await filterPlaces.fill('Missing');
  await el('.map-marker').waitFor({ state: 'detached' });
  await filterPlaces.fill('');
  await page.click('.map-marker');
  await layout(320);
  await page.click('.map-tools button[aria-label="Zoom in"]');
  await el('.private-canvas canvas').waitFor();
  await page.waitForTimeout(520);
  await el('.map-name').first().waitFor();
  assert.ok(await page.evaluate(() => document.querySelector('.private-canvas').clientHeight > 200));
  await shot('map-phone');
  await page.click('.near-tools button:first-of-type');
  await el('.ask-nearby input').fill('What did I save?');
  await page.click('.ask-nearby button[type=submit]');
  await el('.ask-nearby .place-open').waitFor();
  assert.match(await el('.ask-nearby').innerText(), /lakeside walk/);
  await layout(1320);
  await page.waitForTimeout(650);
  await shot('nearby');
  await page.click('.near-tools button:last-of-type');
  await el('.ask-nearby').waitFor({ state: 'detached' });
  await page.click('#language');
  providerName = 'Geoapify';
  await page.click('.find-destination');
  await el('.map-destination .search-disclosure').filter({ hasText: 'Geoapify' }).waitFor();
  await layout(390);
  await el('.map-destination input').fill('湖畔咖啡');
  assert.equal(onlineQueries.length, 3);
  await page.click('.map-destination .online-lookup');
  await el('.map-destination .local-results button').nth(1).waitFor();
  assert.equal(onlineQueries[3], '湖畔咖啡');
  if (process.env.MEMORA_PREVIEWS)
    await el('.map-destination').screenshot({
      path: path.join(process.env.MEMORA_PREVIEWS, 'online-zh.png'),
    });
  await layout(320);
  const nearbyRequest = page.waitForRequest((req) => req.url().endsWith('places/nearby'));
  await el('.map-destination .local-results button').nth(1).click();
  assert.deepEqual((await nearbyRequest).postDataJSON(), {
    latitude: 46.25,
    longitude: -79.125,
    radiusKm: 5,
  });
  await el('.search-origin').filter({ hasText: 'South' }).waitFor();
  assert.equal(place.latitude, 45.25);
  await page.click('.near-tools button:last-of-type');
  providerName = 'Photon';
  await page.click('#language');
  await layout(1320);
  await page.click('.place-select');
  await layout(1320);
  await page.click('.place-open');
  await el('.pin-toggle').filter({ hasText: 'Blue Lake' }).click();
  assert.equal(await address.inputValue(), '22 Garden Avenue, North');
  await page.click('.pin-advanced summary');
  await manual.fill('91, 0');
  await page.click('.pin-form button[type=submit]');
  await el('.pin-form [role=alert]').waitFor();
  assert.equal(place.latitude, 45.25);
  await manual.fill('45.25， -79.125');
  await address.fill('未收录街道');
  assert.equal(await manual.inputValue(), '');
  await page.getByRole('button', { name: 'Keep saved position' }).click();
  assert.equal(await manual.inputValue(), '45.25, -79.125');
  await address.fill('未收录街道六号');
  await page.click('.pin-form .local-lookup');
  await el('.address-search [role=status]').waitFor();
  await page.click('.pin-form button[type=submit]');
  await el('.pin-toggle small').waitFor();
  assert.equal(place.latitude, null);
  assert.equal(place.longitude, null);
  await page.click('#close-reader');
  await el('.map-marker').waitFor({ state: 'detached' });
  await page.click('#language');
  await page.getByRole('heading', { name: '待标记地址' }).waitFor();
  await el('.waiting-places .place-select').click();
  await el('.pin-toggle').filter({ hasText: 'Blue Lake' }).click();
  assert.equal(await address.inputValue(), '未收录街道六号');
  await layout(390);
  if (process.env.MEMORA_PREVIEWS)
    await el('.pin-form').screenshot({
      path: path.join(process.env.MEMORA_PREVIEWS, 'address-zh.png'),
    });
  providerName = 'off';
  await page.getByRole('button', { name: '地图选点' }).click();
  const jump = el('.point-picker input');
  await jump.fill('Lakeview');
  await jump.press('Enter');
  await el('.point-picker .local-results button').click();
  await el('.point-picker .use-center:enabled').waitFor();
  assert.equal(await manual.inputValue(), '');
  await layout(320);
  await layout(390);
  await el('.point-picker .street-hint').waitFor();
  assert.equal(await el('.point-picker .online-lookup').count(), 0);
  providerName = 'Photon';
  assert.equal(tileRequests, 0);
  await el('.point-picker').scrollIntoViewIfNeeded();
  await shot('picker-phone');
  await el('.point-picker canvas').click({ position: { x: 60, y: 185 } });
  await el('.point-picker .use-center').click();
  assert.notEqual(await manual.inputValue(), '45.2, -79.125');
  await page.click('.pin-form button[type=submit]');
  await el('.pin-form').waitFor({ state: 'detached' });
  assert.equal(place.address, '未收录街道六号');
  assert.ok(Math.abs(place.latitude - 45.2) < 0.02);
  await el('.pin-toggle').filter({ hasText: 'Blue Lake' }).click();
  await page.click('.pin-form .unpin');
  assert.ok(place);
  await page.click('.pin-form .unpin');
  await el('.pin-toggle').filter({ hasText: '添加到私人地图' }).waitFor();
  await page.click('#close-reader');
  await el('.map-marker').waitFor({ state: 'detached' });
  assert.equal(place, undefined);
  await page.click('#language');
  await page.click('#places-page .back-notes');
  await layout(1320);
  exampleMap = true;
  await page.click('#places-open');
  await el('.place-cluster').first().waitFor();
  await page.waitForTimeout(700);
  await shot('cluster-map');
  await layout(390);
  await page.waitForTimeout(500);
  await page.click('#language');
  await page.getByRole('heading', { name: '私人地图' }).waitFor();
  await page.setViewportSize({ width: 390, height: 980 });
  await page.waitForTimeout(350);
  await shot('cluster-phone');
  await page.click('#language');
  await el('.place-cluster').first().click();
  await page.waitForTimeout(600);
  assert.equal(tileRequests, 0);
  allowTiles = true;
  await page.getByRole('button', { name: 'Online streets' }).click();
  await el('.osm-credit').waitFor();
  await page.waitForTimeout(600);
  assert.ok(tileRequests > 0);
  await page.click('#places-page .back-notes');
  exampleMap = false;
  await layout(1320);
  await page.click('#batch-open');
  await page.click('#batch-dialog .connections-link');
  await el('#connections-page').waitFor();
  await layout(1320);

  for (const provider of providers) {
    const card = el('[data-provider="' + provider.provider + '"]');
    const button = card.locator('.sync-button');
    await button.click();
    assert.equal(await card.locator('.pairing code').last().textContent(), code);
    assert.ok(await page.evaluate(() => !JSON.stringify(localStorage).includes('a'.repeat(32))));
    assert.match(
      await card.locator('.pairing li').last().innerText(),
      { rednote: /Chrome/, bookmarks: /HTML/, github: /public GitHub username/ }[provider.provider],
    );
    await layout(375);
    if (provider.provider === 'rednote') {
      await card.locator('.pairing > button').click();
      await card.locator('.pairing').waitFor({ state: 'hidden' });
      await button.click();
      await card.locator('.pairing').waitFor();
    }
    Object.assign(provider, {
      connected: true,
      status: 'partial',
      scanned: 24,
      expected: 30,
      imported: 19,
      failed: 1,
      lastSync: now,
      lastSeen: now,
    });
    await card.locator('.sync-frequency').waitFor();
    assert.equal(await card.locator('.pairing').count(), 0);
    assert.match(
      await card.innerText(),
      provider.provider === 'bookmarks' ? /Skipped 6 unsupported/ : /6 items were missing/,
    );
    assert.match(await card.innerText(), /1 failed to import/);
    const menu = card.locator('.sync-frequency select');
    if (provider.provider === 'bookmarks') {
      assert.equal(await menu.count(), 0);
    } else {
      await menu.selectOption('360');
      await card.locator('select:has(option[value="360"]:checked)').waitFor();
      assert.equal(provider.intervalMinutes, 360);
    }
    await card.locator('.helper-resume summary').click();
    assert.ok((await card.locator('code').innerText()).endsWith('--resume ' + provider.provider));
    await button.click();
    await card.getByRole('status').filter({ hasText: 'Queued' }).waitFor();
    assert.ok(await button.isDisabled());
    provider.status = 'complete';
  }
  const first = el('[data-provider="rednote"]');
  providers[0].status = 'syncing';
  providers[0].lastSeen = new Date(Date.now() - 301000).toISOString();
  await first.getByRole('status').filter({ hasText: 'Sync interrupted' }).waitFor();
  assert.ok(await first.locator('.sync-button').isEnabled());
  providers[0].status = 'verification';
  await page.click('#language');
  await first.getByText(/点击“立即同步”重新打开 Chrome/).waitFor();
  await layout(320);
  await first.locator('.connection-foot button').click();
  await first.locator('.connection-confirm button:last-child').click();
  await first.locator('.sync-frequency').waitFor({ state: 'hidden' });
  assert.match(await first.innerText(), /未关联/);
  assert.match(await first.innerText(), /19/);
  await page.click('#account-link');
  await page.click('.profile-heading .connections-link');
  await page.click('#connections-page .back-notes');
  const combined = page.waitForResponse(
    (r) => r.url().includes('memories/browse?') && !new URL(r.url()).searchParams.has('source'),
  );
  await page.click('[data-scope="all"]');
  await combined;
  assert.equal(filter, null);
  await page.click('[data-scope="imported"]');
  for (const name of ['bookmarks', 'github', 'imported', 'rednote']) await choose(name);
  await page.selectOption('.source-filter select', '#connections');
  await el('#connections-page').waitFor();
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    await run(await browser.newPage({ reducedMotion: 'reduce' }));
    console.log(
      'Private map and connector UI passed with three simulated providers in English and Simplified Chinese.',
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
