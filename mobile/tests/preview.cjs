// Pair the native API adapter with an isolated gateway; never read a live connection.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {X509Certificate} = require('node:crypto');
const {spawnSync} = require('node:child_process');
const {identity, waitForCode, client, origin} = require('../../scripts/e2e/support.cjs');

async function run() {
  if (origin !== 'http://127.0.0.1:18150') throw Error('Only the disposable Mailpit service is supported.');
  const read = name => fs.readFileSync(path.resolve(__dirname, '../../.memora-phone/preview', name));
  const url = 'https://' + read('address').toString().trim();
  if (!url.endsWith(':18443')) throw Error('Start the preview HTTPS gateway.');
  const ca = new X509Certificate(read('Memora.cer'));
  const code = read('connect.html').toString().match(/id="code">([0-9]{12})</)?.[1];
  if (!code) throw Error('No preview pairing code.');
  const account = identity();
  const bootstrap = await client();
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'memora-mobile-'));
  const publicPem = path.resolve(temp, 'preview.pem');
  try {
    fs.writeFileSync(publicPem, ca.toString(), {mode: 0o600});
    await bootstrap.api('registration-codes', 'POST', {email: account.email}, 202);
    await bootstrap.api('accounts', 'POST', {...account, code: await waitForCode(account.email)}, 201);
    const result = spawnSync(process.execPath, ['--experimental-strip-types', path.join(__dirname, 'preview.mjs')], {
      env: {
        ...process.env,
        NODE_EXTRA_CA_CERTS: publicPem,
        MEMORA_TEST_URL: url,
        MEMORA_TEST_USER: account.username,
        MEMORA_TEST_PASSWORD: account.password,
        MEMORA_TEST_CODE: code,
      },
      stdio: 'inherit',
    });
    process.exitCode = result.status ?? 1;
  } finally {
    fs.rmSync(publicPem, {force: true});
    fs.rmdirSync(temp);
    await bootstrap.http.dispose();
  }
}

run().catch(error => { console.error(error.message); process.exitCode = 1; });
