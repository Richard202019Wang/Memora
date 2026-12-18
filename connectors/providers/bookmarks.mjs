// Chrome and Safari both export Netscape bookmarks. Parse the chosen file as
// inert data. No browser profile, page fetch, script or favicon is needed.
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { parse } from 'parse5';

const sha = value => createHash('sha256').update(value).digest('hex');
const maxBytes = 10 * 1024 * 1024;
const maxLinks = 20_000;
const ignored = new Set(['script', 'style', 'template', 'noscript', 'svg', 'iframe']);
const sensitive = /[?&#/](?:[\w-]*[-_])?(?:token|accesstoken|authtoken|auth|authorization|password|secret|clientsecret|key|code|session|sid|jwt|sig|signature|apikey|sessionid)=/i;

async function readExport(file, signal) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await handle.stat();
    if (!info.isFile() || !info.size || info.size > maxBytes) throw new Error();
    const bytes = Buffer.alloc(info.size);
    for (let offset = 0; offset < info.size;) {
      signal?.throwIfAborted();
      const {bytesRead} = await handle.read(bytes, offset, info.size - offset, offset);
      if (!bytesRead) throw new Error();
      offset += bytesRead;
    }
    return new TextDecoder('utf-8', {fatal: true}).decode(bytes);
  } finally {
    await handle.close();
  }
}

function publicLink(raw) {
  if (!/^https:\/\/[^/?#@\\]+(?:[/?#]|$)/i.test(raw) || raw.length > 2048 || /[\p{Cc}\\]/u.test(raw)) return;
  try {
    const url = new URL(raw);
    const host = url.hostname;
    if (url.username || url.password || url.port || url.href.length > 2048 || host.length > 253
        || !/^[a-z0-9.-]+\.[a-z][a-z0-9-]+$/.test(host)
        || host.split('.').some(label => !label || label.length > 63 || /^-|-$/.test(label))
        || /\.(localhost|local|internal|lan|home|home\.arpa)$/.test(host)) return;
    // Omit common credentials and signed links instead of retaining their values in note text.
    if (sensitive.test(decodeURIComponent(url.search + url.hash))) return;
    if (/%(?![0-9a-f]{2})/i.test(url.href)) return;
    return url.href;
  } catch {
    return;
  }
}

function* walk(root) {
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (ignored.has(node.tagName)) continue;
    yield node;
    for (let i = (node.childNodes?.length ?? 0) - 1; i >= 0; i--) stack.push(node.childNodes[i]);
  }
}

function titleOf(anchor, url) {
  let text = '';
  for (const node of walk(anchor)) if (node.nodeName === '#text') text += node.value;
  const title = text.replace(/[\s\p{Cc}\u202a-\u202e\u2066-\u2069]+/gu, ' ').trim() || new URL(url).hostname;
  return title.slice(0, 120).replace(/[\ud800-\udbff]$/, '');
}

function extract(html) {
  // Cap markup as well as bytes before constructing a DOM from a local file.
  if (!/^\s*<!doctype\s+netscape-bookmark-file-1\s*>/i.test(html)
      || html.split('<', 100_001).length > 100_000) throw new Error();
  const entries = new Map();
  const skipped = new Set();
  let count = 0, foundList = false;
  for (const node of walk(parse(html))) {
    if (node.tagName === 'dl') foundList = true;
    if (node.tagName !== 'a') continue;
    if (++count > maxLinks) throw new Error();
    const raw = node.attrs.find(a => a.name === 'href')?.value.trim() ?? '';
    const url = publicLink(raw);
    if (!url) { skipped.add(sha(raw)); continue; }
    const id = sha(url);
    if (!entries.has(id)) entries.set(id, {
      id, title: titleOf(node, url), body: url, author: '', url, kind: 'link', images: []
    });
  }
  if (!foundList) throw new Error();
  return {entries, skipped: skipped.size};
}

export async function openBookmarks({file, signal}) {
  signal?.throwIfAborted();
  let archive;
  try {
    archive = extract(await readExport(file, signal));
  } catch {
    signal?.throwIfAborted();
    throw new Error('Invalid or unavailable bookmarks export');
  }
  const {entries, skipped} = archive;
  return {
    account: sha('bookmarks'),
    // Exports are complete snapshots. The common runner skips known IDs.
    async list() {
      signal?.throwIfAborted();
      const items = Array.from(entries.keys(), id => ({id}));
      return {items, expected: items.length + skipped, complete: skipped === 0};
    },
    async read({id}) {
      signal?.throwIfAborted();
      if (!entries.has(id)) throw new Error('Unknown bookmark');
      return entries.get(id);
    },
    async close() { entries.clear(); }
  };
}
