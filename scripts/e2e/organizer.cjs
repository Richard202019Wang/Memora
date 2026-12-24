'use strict';
// Real pgvector, local Ollama and a disposable server. Never pass a personal account.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { origin, client } = require('./support.cjs');
const { setTimeout: delay } = require('node:timers/promises');
async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const context = await browser.newContext({
      locale: 'en-CA',
      timezoneId: 'America/Toronto',
      viewport: { width: 1250, height: 880 },
      reducedMotion: 'reduce',
    });
    const user = await client(context.request);
    await user.register();
    const data = {
      title: 'Studio access',
      content: 'A pass for the winter workshop. Bring a badge.',
    };
    const first = await user.api('memories', 'POST', data, 201);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status() + ' ' + r.url());
    });
    page.setDefaultTimeout(8000);
    await page.goto(origin);
    const el = (s) => page.locator(s);
    const click = (s) => el(s).first().click();
    const scan = async () => {
      await page.evaluate(() => document.fonts.ready);
      assert.ok(
        await page.evaluate(() =>
          [document.documentElement, ...document.querySelectorAll('dialog[open]')].every(
            (d) => d.scrollWidth <= d.clientWidth + 1,
          ),
        ),
      );
      if (process.env.QA_AXE) {
        if (!(await page.evaluate(() => !!window.axe)))
          await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
        const issues = await page.evaluate(async () =>
          (await axe.run({ runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } })).violations.map(
            (x) => [x.id, x.nodes.map((y) => y.target)],
          ),
        );
        assert.deepEqual(issues, []);
      }
    };
    await click('.collection-card');
    await click('.purpose-label button');
    await el('.type-editor input').fill('Workshop pass');
    await scan();
    await click('.type-editor button[type=submit]');
    await el('.purpose-label button').filter({ hasText: 'Workshop pass' }).waitFor();
    await click('.add-reminder');
    await click('.time-options button');
    await scan();
    await click('.time-actions button[type=submit]');
    await el('[role=switch][aria-checked=true]').waitFor();
    await click('.add-reminder');
    await click('.time-actions button[type=submit]');
    await page.waitForFunction(() => document.querySelectorAll('.reminder-switch').length === 2);
    await click('.reminder-switch');
    await el('[role=switch][aria-checked=false]').waitFor();
    assert.equal((await user.api('reminders')).length, 1);
    await click('#close-reader');
    await el('.type-filter select').selectOption('custom:Workshop pass');
    await click('#language');
    await click('#reminders-open');
    await el('.agenda [aria-checked=false]').waitFor();
    await scan();
    await click('.agenda [aria-checked=false]');
    await page.waitForFunction(
      () => document.querySelectorAll('.agenda [aria-checked=true]').length === 2,
    );
    await click('.reminder-time');
    await el('input[type=datetime-local]').fill('2098-02-23T11:45');
    await click('.time-actions button[type=submit]');
    await el('time[datetime="2098-02-23T16:45:00Z"]').waitFor();
    await click('.reminder-title');
    await el('.add-reminder').waitFor();
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 840 });
      await scan();
    }
    await click('#close-reader');
    await el('.type-filter select').selectOption('');
    const second = await user.api('memories', 'POST', data, 201);
    const url = 'memories/' + second.id;
    const deadline = Date.now() + 120000;
    let current;
    do {
      await delay(1000);
      current = await user.api(url);
    } while (
      (!current.organized || !(await user.api('memories/' + first.id)).organized) &&
      Date.now() < deadline
    );
    assert.equal(current.purpose, 'custom:Workshop pass');
    assert.equal(current.confirmedPurpose, false);
    const related = await user.api(url + '/related');
    assert.deepEqual(
      related.map((r) => r.id),
      [first.id],
    );
    await page.reload();
    await click('.collection-card');
    await click('.related button');
    await click('.note-back');
    await el('.confirm-purpose').waitFor();
    await click('#close-reader');
    const dueAt = new Date(Date.now() + 5000).toISOString();
    await user.api(url + '/reminders', 'POST', { dueAt }, 201);
    await page.reload();
    await el('.due-alert').waitFor({ timeout: 16000 });
    await click('.due-alert button');
    await el('.agenda .reminder-title').first().waitFor();
    assert.deepEqual(errors, []);
    console.log(
      'Passed custom type, kNN, related navigation, two schedules, on/off, rescheduling, timezone, due alert and responsive checks.',
    );
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
