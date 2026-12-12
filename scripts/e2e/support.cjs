// Shared helpers for a local, disposable Memora instance. Requires Node 22+.
const assert = require('node:assert/strict');
const {randomBytes} = require('node:crypto');
const {setTimeout: delay} = require('node:timers/promises');
const {request} = require('playwright-core');

const origin = process.env.MEMORA_TEST_URL || 'http://127.0.0.1:18150';
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d{4,5}$/, 'Provide a dedicated loopback origin without a trailing slash.');
assert.notEqual(Number(new URL(origin).port), 8080, 'Do not run tests against the normal web server.');
const base = origin + '/api/v1/';
const mail = 'http://127.0.0.1:18025/api/v1/';

function identity() {
  const username = 'test-' + randomBytes(6).toString('hex');
  return {username, email: username + '@example.test', password: randomBytes(16).toString('hex')};
}

async function waitForCode(email, subject = 'Your Memora verification code') {
  const inbox = async path => {
    const response = await fetch(mail + path, {redirect: 'error', signal: AbortSignal.timeout(5000)});
    assert.ok(response.ok, 'Start the disposable Mailpit service first.');
    return response.json();
  };
  for (let i = 0; i < 30; i++) {
    const list = await inbox('messages');
    const found = list.messages.find(m => m.Subject === subject && m.To.some(t => t.Address === email));
    if (found) {
      const message = await inbox('message/' + encodeURIComponent(found.ID));
      const code = message.Text.match(/\b\d{6}\b/);
      assert.ok(code && message.Text.includes('This code expires'), 'Expected an English code email');
      return code[0];
    }
    await delay(250);
  }
  throw Error('No code in Mailpit for the new test account.');
}

async function client(http) {
  if (!http) http = await request.newContext();
  let token;
  async function api(path, method = 'GET', data, expected = 200) {
    const headers = token ? {'X-CSRF-TOKEN': token} : {};
    const payload = path === 'login' ? {form: data} : {data};
    const response = await http.fetch(base + path, {headers, method, ...payload, maxRedirects: 0, timeout: 180000});
    assert.equal(response.status(), expected, [method, path, 'expected', expected, 'got', response.status()].join(' '));
    return response.headers()['content-type']?.includes('json') ? response.json() : null;
  }
  async function session() {
    const state = await api('session');
    assert.equal(state.mailMode, 'preview', 'Use the Mailpit profile with a disposable database.');
    token = state.csrfToken;
    return state;
  }
  await session();
  async function register() {
    const user = identity();
    await api('registration-codes', 'POST', {email: user.email}, 202);
    await api('accounts', 'POST', {...user, code: await waitForCode(user.email)}, 201);
    await api('login', 'POST', {username: user.username, password: user.password}, 204);
    assert.equal((await session()).username, user.username);
  }
  async function ready(ids) {
    const end = Date.now() + 90000;
    for (const id of ids) {
      while ((await api('assistant/readiness/' + id)).status !== 'ready') {
        if (Date.now() > end) throw Error('Indexing timeout. Check the local embedding model.');
        await delay(500);
      }
    }
  }
  async function ask(question, language) {
    const reply = await api('assistant', 'POST', {question, language});
    assert.notEqual(reply.status, 'indexing', 'Wait for indexing before measuring a question.');
    return reply;
  }
  return {api, register, ready, ask, session, http};
}
module.exports = {origin, base, identity, waitForCode, client};
