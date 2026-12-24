// A claim is a revocable lease on a single user's provider. No Memora password,
// browser cookies or signed platform links cross the helper boundary.
export function agent(token, port = 8080) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid local port');
  return async (path, data) => {
    const multipart = data instanceof FormData;
    const response = await fetch('http://127.0.0.1:' + port + '/api/v1/connector-agent/' + path, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(90_000),
      headers: { Authorization: 'Bearer ' + token, ...(multipart ? {} : { 'Content-Type': 'application/json' }) },
      body: multipart ? data : JSON.stringify(data || {})
    });
    if (!response.ok) throw Object.assign(new Error('Helper request failed'), { status: response.status });
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  };
}

function upload(item, run, account) {
  const { id, title, body, author, url, kind, images } = item;
  const meta = { run, account, id, title, body, author, url, kind, images: images.length };
  const form = new FormData();
  form.append('item', new Blob([JSON.stringify(meta)], {type: 'application/json'}), 'item.json');
  for (const image of images) form.append('images', new Blob([image.bytes], {type: image.type}), 'photo');
  return form;
}

// The server is the checkpoint. A lost acknowledgement cannot commit a second copy.
// Never infer a deletion from a missing card, a stale count, or a partial response.
export async function synchronize({ request, open, options = {}, onProgress = () => {}, signal }) {
  const work = await request('poll');
  if (!work) return null;
  const { run, interactive } = work;
  const full = work.full || !!options.snapshotDir;
  const abort = new AbortController();
  const active = signal ? AbortSignal.any([signal, abort.signal]) : abort.signal;
  const timer = setInterval(() => {
    request('heartbeat', {run}).catch(() => abort.abort());
  }, 45_000);
  const result = { run, full, status: 'error', scanned: 0, expected: null, failed: 0 };
  let session, created = 0, images = 0, skipped = 0;
  try {
    session = await open({ ...options, interactive, signal: active });
    const { account } = session;
    if (work.account && work.account !== account) throw Object.assign(new Error(), {code:'wrong-account'});
    const known = new Set(await request('known', {run, account}));
    const shelf = await session.list({known, full});
    result.expected = shelf.expected;
    result.scanned = new Set(shelf.items.map(card => card.id)).size;
    if (result.scanned !== shelf.items.length) throw new Error('Repeated keys');
    let consecutive = 0;
    // Oldest first makes the newest saves rise to the top of the collection.
    for (const card of [...shelf.items].reverse()) {
      active.throwIfAborted();
      if (known.has(card.id)) { skipped++; continue; }
      try {
        const item = await session.read(card);
        active.throwIfAborted();
        if (item.id !== card.id) throw new Error('Mismatched item');
        const ack = await request('item', upload(item, run, account));
        if (ack.created) {
          created++;
          images += item.images.length;
        } else skipped++;
        consecutive = 0;
        onProgress({created, images, skipped, failed: result.failed, total: result.scanned});
      } catch (error) {
        result.failed++;
        // Recover isolated unavailable items. Stop on site limits, authentication,
        // lost ownership, transport errors and repeated layout failures.
        if (!(error.code === 'incomplete' || error.code === 'unavailable'
            || [400,413,422].includes(error.status)) || (++consecutive >= 3 && !options.snapshotDir)) throw error;
      }
    }
    result.status = shelf.complete && !result.failed ? 'complete' : 'partial';
  } catch (error) {
    if (['login','verification','wrong-account'].includes(error.code)) result.status = error.code;
    else if (error.code === 'limit') result.status = 'verification';
    else if (error.name === 'TimeoutError' || error.status >= 500 ||
        ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EAI_AGAIN', 'ENETUNREACH', 'ENOTFOUND',
          'UND_ERR_CONNECT_TIMEOUT'].includes(error.cause?.code ?? error.code)) result.status = 'network';
  } finally {
    clearInterval(timer);
    await session?.close().catch(() => {});
  }
  await request('finish', result);
  return { status: result.status, created, images, skipped, failed: result.failed, scanned: result.scanned };
}
