import { createInterface } from 'node:readline/promises';
import { createHash, randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { stdin, stdout } from 'node:process';
import { Writable } from 'node:stream';
import { isAbsolute, join } from 'node:path';
import { lstat, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { providers } from './providers/index.mjs';
import { agent, synchronize } from './runner.mjs';

process.umask(0o077);
const root = join(homedir(), '.memora-connectors');
const stop = new AbortController();
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => stop.abort());

async function privateDirectory(path) {
  await mkdir(path, { recursive: true, mode: 0o700 });
  const info = await lstat(path);
  if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077)) throw new Error();
}

async function ask(message, hidden = false) {
  stdout.write(message);
  const output = hidden ? new Writable({ write(_c, _e, callback) { callback(); } }) : stdout;
  const prompt = createInterface({ input: stdin, output, terminal: true, historySize: 0 });
  prompt.on('SIGINT', () => stop.abort());
  try {
    return (await prompt.question('', {signal: stop.signal})).trim();
  } finally {
    prompt.close();
    if (hidden) stdout.write('\n');
  }
}

async function localPath(message, directory = false) {
  const path = (await ask(message)).replace(/^['"]|['"]$/g, '');
  if (!isAbsolute(path) || !(directory ? (await lstat(path)).isDirectory() : (await lstat(path)).isFile())) {
    throw new Error('Invalid path');
  }
  return path;
}

const accountSlot = owner => createHash('sha256').update(owner).digest('hex');

async function save(config) {
  const tmp = join(root, randomUUID());
  await writeFile(tmp, JSON.stringify(config), {flag:'wx', mode:0o600});
  await rename(tmp, join(root, config.provider + '-' + config.slot + '.json'));
}

async function pair() {
  if (!stdin.isTTY || !stdout.isTTY) throw new Error();
  const code = await ask('One-time code from Memora (hidden): ', true);
  if (!/^[a-f0-9]{32}$/.test(code)) throw new Error();
  const {provider, owner, token} = await agent(code)('exchange');
  if (!providers.has(provider) || !/^[a-zA-Z0-9._-]{3,40}$/.test(owner) || !/^[a-f0-9]{64}$/.test(token)) throw new Error();
  const answer = await ask('Import ' + provider + ' into Memora account ' + owner + ' on this Mac? Type yes to continue: ');
  if (answer !== 'yes') {
    console.log('No items imported. Disconnect this helper in Memora.');
    return;
  }
  const options = await providers.get(provider).setup(ask, localPath);
  // Every new pairing starts with a fresh, isolated browser profile.
  const config = { provider, token, options, profile:randomUUID(), slot:accountSlot(owner) };
  await save(config);
  return config;
}

async function resume(name) {
  if (!providers.has(name)) throw new Error();
  const prefix = name + '-';
  const matches = (await readdir(root)).filter(file => file.startsWith(prefix) && file.endsWith('.json'));
  let selected = matches[0];
  if (matches.length > 1) {
    if (!stdin.isTTY) throw new Error();
    selected = prefix + accountSlot(await ask('Which Memora username should resume? ')) + '.json';
  }
  if (!matches.includes(selected)) throw new Error();
  const file = join(root, selected);
  const info = await lstat(file);
  if (!info.isFile() || info.uid !== process.getuid() || (info.mode & 0o077)) throw new Error();
  const config = JSON.parse(await readFile(file,'utf8'));
  if (config.provider !== name || !/^[a-f0-9]{64}$/.test(config.slot) || selected !== prefix + config.slot + '.json' || !/^[a-f0-9-]{36}$/.test(config.profile)
      || !/^[a-f0-9]{64}$/.test(config.token)) throw new Error();
  return config;
}

async function main(args) {
  await privateDirectory(root);
  if (args.length && (args.length !== 2 || args[0] !== '--resume')) throw new Error();
  const config = args.length ? await resume(args[1]) : await pair();
  if (!config) return;
  const {provider, token, options, profile} = config;
  const profileDir = join(root, profile);
  await privateDirectory(profileDir);
  const request = agent(token);
  const {open} = providers.get(provider);
  console.log('Local helper ready. Keep this window open. Use Sync now in Memora for a full scan.');
  let offline = false;
  while (!stop.signal.aborted) {
    try {
      const result = await synchronize({
        request, open, options:{ ...options, profileDir }, signal:stop.signal,
        onProgress({created, images, total}) {
          if (created % 25 === 0) console.log('Saved', created, 'notes and', images, 'images. Scanned', total, 'items.');
        }
      });
      offline = false;
      if (result) {
        console.log('Status', result.status, '| Saved', result.created, '| Skipped', result.skipped, '| Failed', result.failed);
        if (['verification','login','error'].includes(result.status)) {
          console.log('Check the source and choose Sync now in Memora to retry. Do not retry while rate limited.');
        }
        if (result.status === 'wrong-account') console.log('Disconnect, pair again and sign in with the intended account.');
        if (options.snapshotDir && ['complete','partial'].includes(result.status)) {
          delete options.snapshotDir;
          await save(config);
          console.log('Snapshot processed. Choose Sync now to sign in with the same account in Chrome.');
          if (result.failed) console.log('Uncommitted items can be retried from the live feed.');
        }
      }
    } catch (e) {
      if (e.status === 401 || e.status === 403) {
        console.log('Connection revoked. Use a fresh pairing code to connect again.');
        return;
      }
      if (!offline) console.log('Waiting for Memora on this Mac. Committed notes will be skipped on retry.');
      offline = true;
    }
    await wait(offline ? 30_000 : 10_000, undefined, {signal:stop.signal});
  }
}

main(process.argv.slice(2)).catch(() => {
  if (stop.signal.aborted) return;
  console.error('Could not start. Check Memora on port 8080, the pairing code, and local file permissions.');
  console.error('If pairing was interrupted, disconnect in Memora and pair again.');
  process.exitCode = 1;
});
