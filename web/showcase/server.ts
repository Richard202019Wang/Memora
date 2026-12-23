import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { read, validate } from './reader.ts';

const types: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript',
  css: 'text/css',
  webp: 'image/webp',
  txt: 'text/plain; charset=utf-8',
  svg: 'image/svg+xml',
};
const limit = 10;
const root = new URL('../target/site/', import.meta.url);
const policy =
  "default-src 'none'; base-uri 'none'; img-src 'self'; font-src data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'";

// One loopback preview process, anonymous browser cookies and a backstop across all cookies.
// The static deployment has no model endpoint. This is not a public proxy.
export function preview(live = false, reader = read) {
  const visitors = new Map<string, number>();
  let total = 0,
    busy = false,
    day = '';
  function budget(req: IncomingMessage, res: ServerResponse) {
    const today = new Date().toISOString().slice(0, 10);
    if (day !== today) {
      visitors.clear();
      total = 0;
      day = today;
    }
    const key = /(?:^|; *)memora_guest=([a-f0-9-]{36})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
    const id = key && visitors.has(key) ? key : randomUUID();
    if (id !== key)
      res.setHeader(
        'Set-Cookie',
        'memora_guest=' + id + '; Path=/guest; SameSite=Strict; HttpOnly; Max-Age=86400',
      );
    return { id, used: visitors.get(id) || 0 };
  }
  return createServer(async (req, res) => {
    const host = '127.0.0.1:' + req.socket.localPort;
    const end = (code: number, body: string | Buffer = '') => {
      res.statusCode = code;
      res.end(body);
    };
    const url = req.url || '';
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', policy);
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.headers.host !== host) return end(403);
    if (url === '/guest/ask' && live) {
      if (
        req.method !== 'POST' ||
        req.headers.origin !== 'http://' + host ||
        req.headers['content-type'] !== 'application/json'
      )
        return end(403);
      const len = Number(req.headers['content-length']);
      if (!Number.isInteger(len) || len < 1 || len > 32768) return end(413);
      let query;
      try {
        const data: Buffer[] = [];
        for await (const chunk of req) data.push(chunk);
        query = validate(JSON.parse(Buffer.concat(data).toString()));
      } catch {
        return end(400);
      }
      if (!query) return end(400);
      if (busy) return end(503);
      const { id, used } = budget(req, res);
      if (used >= limit || total >= 60) return end(429);
      const aborted = new AbortController();
      res.once('close', () => aborted.abort());
      busy = true;
      try {
        const result = await reader(query, AbortSignal.any([aborted.signal, AbortSignal.timeout(30000)]));
        total++;
        visitors.set(id, used + 1);
        res.setHeader('Content-Type', 'application/json');
        end(200, JSON.stringify({ ...result, remaining: Math.min(60 - total, limit - used - 1) }));
      } catch (e) {
        end(e instanceof RangeError ? 422 : 503);
      } finally {
        busy = false;
      }
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return end(405);
    const path = url === '/' ? 'index.html' : url.slice(1);
    if (
      !/^(index\.html|(?:privacy|terms)(?:\.zh)?\.html|policies\.css|site\.(css|js)|mark\.svg|(?:credits|[a-z-]+-license)\.txt|photos\/[a-z]+\.webp)$/.test(
        path,
      )
    )
      return end(404);
    try {
      const body = await readFile(new URL(path, root));
      res.setHeader('Content-Type', types[path.split('.').pop()!]);
      end(
        200,
        live && path === 'index.html'
          ? body.toString().replace('<html lang="en">', '<html lang="en" data-local-reader="yes">')
          : body,
      );
    } catch {
      end(404);
    }
  });
}
if (import.meta.main) {
  const live = process.argv.includes('--ai');
  preview(live).listen(4173, '127.0.0.1', () =>
    console.log(
      'Memora website at http://127.0.0.1:4173/ (' + (live ? 'local Ollama' : 'standalone') + ')',
    ),
  );
}
