// Only read the user's Saved → Notes feed. Signed card links live for one scan
// in this process. Neither the server nor the runner receives these links.
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const origins = new Set(['https://www.rednote.com', 'https://www.xiaohongshu.com']);
const idPattern = /^[0-9a-z]{24}$/i;
const maxImage = 10 * 1024 * 1024;
const maxGallery = 150 * 1024 * 1024;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
class RednoteError extends Error {
  constructor(code) { super(code); this.code = code; }
}
function check(ok, code = 'incomplete') {
  if (!ok) throw new RednoteError(code);
}

// Strip sensitive URLs, local paths and Playwright diagnostics at the provider boundary.
function safe(fn, signal) {
  return async (...args) => {
    try {
      signal?.throwIfAborted();
      return await fn(...args);
    } catch (error) {
      if (error instanceof RednoteError) throw error;
      throw new RednoteError(signal?.aborted ? 'cancelled' : 'unavailable');
    }
  };
}

function image(bytes, width, height, type) {
  check(bytes.length >= 24 && bytes.length <= maxImage);
  check([width, height].every(n => Number.isSafeInteger(n) && n > 0) && width * height <= 24_000_000);
  const webp = bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP'
    && bytes.readUInt32LE(4) + 8 === bytes.length;
  const png = bytes.toString('hex', 0, 8) === '89504e470d0a1a0a';
  const jpeg = bytes.toString('hex', 0, 3) === 'ffd8ff' && bytes.toString('hex', bytes.length - 2) === 'ffd9';
  check((webp && type === 'image/webp') || (png && type === 'image/png') || (jpeg && type === 'image/jpeg'));
  return { bytes, type };
}

function note(id, origin, { title, body, author }, video, images) {
  check([title, body, author].every(s => typeof s === 'string' && !s.includes('\0')));
  check(title.length <= 120 && body.length <= 10000 && author.length <= 256);
  check(title || body || images.length);
  return {
    id, title: title.trim() || (video ? 'Rednote video' : 'Rednote post'),
    body, author, url: origin + '/explore/' + id, kind: video ? 'video' : 'post', images
  };
}

// Read the local pilot archive as data. Never execute an archive script, follow
// its URLs, or resolve a file outside its root. Materialize one gallery at a time.
async function snapshot(directory, signal) {
  const root = await realpath(directory);
  async function file(name, limit) {
    signal?.throwIfAborted();
    const path = join(root, name);
    check(await realpath(path) === path);
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await handle.stat();
      check(stat.isFile() && stat.size > 0 && stat.size <= limit);
      return await handle.readFile({ signal });
    } finally {
      await handle.close();
    }
  }
  const json = async (name, limit = 256 * 1024) => JSON.parse((await file(name, limit)).toString('utf8'));
  const [{ key: account }, catalog] = await Promise.all([json('account.json'), json('catalog.json', 32 * 1024 * 1024)]);
  check(typeof account === 'string' && /^[a-f0-9]{64}$/.test(account), 'wrong-account');
  check(Array.isArray(catalog.rows) && Number.isSafeInteger(catalog.expected) && catalog.expected >= 0);
  const cards = new Map();
  for (const { id, link } of catalog.rows) {
    check(typeof id === 'string' && idPattern.test(id) && !cards.has(id));
    const { origin } = new URL(link);
    check(origins.has(origin) && link === origin + '/explore/' + id);
    cards.set(id, origin);
  }
  return {
    account,
    async list() {
      return { items: Array.from(cards.keys(), id => ({ id })), expected: catalog.expected, complete: catalog.expected === cards.size };
    },
    async read({ id }) {
      check(cards.has(id));
      const prefix = 'notes/' + id + '/';
      const record = await json(prefix + 'note.json');
      const origin = cards.get(id);
      check(record.complete === true && record.id === id && record.link === origin + '/explore/' + id);
      check(['photo', 'video'].includes(record.type));
      const video = record.type === 'video';
      check(Array.isArray(record.images) && record.expectedImages === record.images.length);
      check(video ? !record.expectedImages : record.expectedImages > 0 && record.expectedImages <= 20);
      const images = [];
      let total = 0;
      for (const [position, item] of record.images.entries()) {
        const ext = item.name?.split('.').pop();
        check(['webp', 'png', 'jpg'].includes(ext) && item.index === position + 1);
        check(item.name === 'photo-' + String(item.index).padStart(2, '0') + '.' + ext);
        const bytes = await file(prefix + item.name, maxImage);
        total += bytes.length;
        check(total <= maxGallery && item.bytes === bytes.length && item.hash === sha(bytes));
        images.push(image(bytes, item.width, item.height, 'image/' + (ext === 'jpg' ? 'jpeg' : ext)));
      }
      return note(id, origin, record, video, images);
    },
    async close() {}
  };
}

// A small recent overlap tolerates reordered cards and simultaneous saves and
// removals. Full scans ignore overlap and expose a stalled/partial shelf.
export async function scanSaved({ known = new Set(), full = true } = {}, pageAt, advance) {
  const cards = new Map();
  let expected, idle = 0, complete = false;
  for (let round = 0; round < 600; round++) {
    const page = await pageAt();
    if (round === 0) expected = page.expected;
    check(expected === page.expected);
    const previous = cards.size;
    for (const row of page.rows) {
      if (!cards.has(row.id)) check(row.index === cards.size);
      else check(cards.get(row.id).index === row.index);
      cards.set(row.id, row);
    }
    if (page.end || expected === cards.size) {
      complete = expected === null || cards.size === expected;
      break;
    }
    if (!full && cards.size >= 20 && [...cards.keys()].slice(-20).every(id => known.has(id))) {
      complete = true;
      break;
    }
    idle = cards.size === previous ? idle + 1 : 0;
    if (idle >= (page.bottom ? 4 : 12)) break;
    await advance(page.bottom && idle > 0);
  }
  check(cards.size || (complete && expected === 0));
  return { cards, expected, complete };
}

function official(href) {
  const url = new URL(href);
  return origins.has(url.origin) && !url.username && !url.password;
}

async function browser({ profileDir, interactive, signal }) {
  check(profileDir, 'unavailable');
  const { chromium } = await import('playwright-core');
  const context = await chromium.launchPersistentContext(profileDir, {
    channel: 'chrome', chromiumSandbox: true, headless: !interactive,
    viewport: { width: 1260, height: 895 }, acceptDownloads: false,
    locale: 'zh-CN', permissions: [], serviceWorkers: 'block'
  });
  const close = async () => {
    signal?.removeEventListener('abort', close);
    await context.close().catch(() => {});
  };
  signal?.addEventListener('abort', close, { once: true });
  let blocked;
  const pause = ms => wait(ms, undefined, { signal });
  try {
    signal?.throwIfAborted();
    context.setDefaultTimeout(7000);
    context.on('response', response => {
      if (response.status() === 429) blocked = 'limit';
      if (!blocked && response.request().isNavigationRequest()) {
        if (response.status() === 401) blocked = 'login';
        if (response.status() === 403) blocked = 'verification';
      }
    });
    await context.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      if ((request.isNavigationRequest() && !official(url.href))
        || request.resourceType() === 'media' || /\.(mp4|m4s|m3u8|mp3|aac|flv|mov)$/i.test(url.pathname)) {
        return route.abort();
      }
      return route.fallback();
    });
    const profile = context.pages()[0] ?? await context.newPage();
    // An interactive session presents the site's own login and challenge UI.
    // A scheduled session stops immediately and waits for the next user action.
    async function guard(page, allowLogin = false) {
      const deadline = Date.now() + 180_000;
      while (true) {
        check(!blocked, blocked);
        check(!page.isClosed() && official(page.url()), 'unavailable');
        const issue = await page.evaluate(() => {
          const shown = s => [...document.querySelectorAll(s)].some(el =>
            el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
          // A saved post may itself talk about verification or login. Prefer
          // visible site dialogs and use page text only on an interstitial.
          const text = shown('#noteContainer .note-content,.feeds-container section.note-item')
            ? [...document.querySelectorAll('[role="alert"],[role="dialog"],.reds-toast,.toast,.error-container')]
              .filter(el => el.getClientRects().length).map(el => el.innerText).join(' ')
            : document.body?.innerText.slice(0, 600) || '';
          if (/访问频繁|操作过于频繁|已达上限|操作太快|请稍后重试|too many requests/i.test(text)) return 'limit';
          if (shown('[class*="captcha"],iframe[src*="captcha"],.verify-container') || /captcha|verify/i.test(location.pathname)
            || /安全验证|验证码验证|账号异常|人机验证|滑动验证|请完成验证|风险提示|验证后继续|访问受限|安全限制|网络环境存在风险|IP存在风险|verify you are human/i.test(text)) return 'verification';
          if (shown('.login-container,.login-modal,[class*="qrcode-login"]') || /扫码登录|扫码并确认|Scan to log in/i.test(text)) {
            return 'login';
          }
          return null;
        });
        if (!issue) return;
        check(interactive && Date.now() < deadline && (issue === 'verification' || (allowLogin && issue === 'login')), issue);
        await page.bringToFront();
        await pause(1500);
      }
    }
    async function navigate(page, url) {
      check(!blocked, blocked);
      check(official(url), 'unavailable');
      // Chrome can reject goto for an empty HTTP error response. The
      // response event still tells us to stop immediately on rate limits.
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 35_000 }).catch(() => null);
      check(!blocked, blocked);
      check(response?.ok(), 'unavailable');
    }

    await navigate(profile, 'https://www.xiaohongshu.com/explore');
    await pause(2100);
    await guard(profile, true);
    const login = profile.getByText(/^(登录|立即登录|登录\/注册|Log in|Sign in)$/i).filter({ visible: true }).first();
    if (await login.isVisible()) {
      check(interactive, 'login');
      await login.click();
      await pause(1300);
      await guard(profile, true);
    }
    const me = profile.getByText(/^(我|Me|个人主页|我的主页)$/i).filter({ visible: true }).first();
    await me.waitFor({ timeout: 10_000 }).catch(() => {});
    check(await me.isVisible(), 'login');
    await me.click();
    await pause(1800);
    await guard(profile);

    const self = 'a.active.router-link-exact-active.link-wrapper[href*="/user/profile/"]';
    const inView = async locator => {
      const tabs = locator.filter({ visible: true });
      const indices = await tabs.evaluateAll(elements => elements.flatMap((el, i) => {
        const { left, right } = el.getBoundingClientRect();
        return left >= 0 && right <= innerWidth && !el.closest('[hidden],[aria-hidden=true]') ? [i] : [];
      }));
      check(indices.length === 1);
      return tabs.nth(indices[0]);
    };
    const saved = await inView(profile.locator('.reds-tab-item.sub-tab-list').filter({
      hasText: /^\s*(收藏|Collections?|Saved|Favorites?)(?:\s*[\d.,万千+]+)?\s*$/i
    }));
    const { origin, pathname } = new URL(profile.url());
    const account = sha(origin + pathname);
    async function owner() {
      check(!blocked, blocked);
      const url = new URL(profile.url());
      check(official(url.href) && url.origin === origin && url.pathname === pathname
        && /^\/user\/profile\/[a-z0-9]{24}$/i.test(pathname), 'wrong-account');
      check(await profile.locator(self).filter({ visible: true }).evaluateAll(links => links.some(link =>
        link.origin === location.origin && link.pathname === location.pathname)), 'wrong-account');
    }
    await owner();
    const active = tab => tab.evaluate(node => node.classList.contains('active'));
    if (!await active(saved)) {
      await saved.click();
      await pause(1800);
      await guard(profile);
    }
    check(await active(saved));
    const notes = await inView(profile.locator('.reds-tab-item:not(.sub-tab-list)').filter({ hasText: /^(笔记|Notes)/i }));
    if (!await active(notes)) {
      await notes.click();
      await pause(1800);
      await guard(profile);
    }

    async function pageAt() {
      await guard(profile);
      await owner();
      check(await active(saved) && await active(notes));
      const shelf = await notes.evaluate(readShelf);
      check(shelf);
      for (const card of shelf.rows) {
        const link = new URL(card.href);
        check(official(card.href) && link.origin === origin && idPattern.test(card.id)
          && [pathname + '/' + card.id, '/explore/' + card.id].includes(link.pathname));
      }
      return shelf;
    }
    const advance = async stalled => {
      await profile.mouse.wheel(0, 730);
      await pause(stalled ? 5200 : 1300);
    };
    let cards = new Map();
    let reader;
    const responses = new Map();
    let lastRead = 0;
    return {
      account,
      async list(options) {
        await profile.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        await profile.mouse.move(640, 500);
        await pause(1100);
        const result = await scanSaved(options, pageAt, advance);
        cards = result.cards;
        return { items: Array.from(cards.keys(), id => ({ id })), expected: result.expected, complete: result.complete };
      },
      async read({ id }) {
        const card = cards.get(id);
        check(card);
        await pause(Math.max(0, 4200 - (Date.now() - lastRead)));
        await guard(profile);
        await owner();
        check(await active(saved) && await active(notes));
        if (!reader) {
          reader = await context.newPage();
          reader.on('response', response => {
            if (response.request().resourceType() === 'image') responses.set(response.url(), response);
          });
        }
        lastRead = Date.now();
        responses.clear();
        await navigate(reader, card.href);
        await reader.locator('#noteContainer .note-content').first().waitFor({ state: 'attached' }).catch(() => {});
        await pause(650);
        await guard(reader);
        const current = () => {
          const url = new URL(reader.url());
          check(official(url.href) && url.origin === origin
            && [pathname + '/' + id, '/explore/' + id].includes(url.pathname), 'unavailable');
        };
        current();
        const result = await readNote(reader, card, responses, pause, guard);
        await guard(reader);
        await owner();
        current();
        return result;
      },
      close
    };
  } catch (error) {
    await close();
    throw error;
  }
}

// Runs in the browser, where some cards may be virtualized.
function readShelf(noteTab) {
  const feeds = [...document.querySelectorAll('.feeds-container')].filter(f =>
    !f.closest('[hidden],[aria-hidden=true]') && getComputedStyle(f).visibility !== 'hidden'
    && f.parentElement.clientHeight > 10 && f.getBoundingClientRect().left >= 0
    && f.getBoundingClientRect().left < innerWidth * 0.8 && f.closest('.user-page')
    && f.parentElement.contains(noteTab));
  if (feeds.length !== 1) return null;
  const feed = feeds[0];
  const tab = noteTab.innerText.trim();
  const count = tab.replaceAll(',', '').match(/(?:笔记|Notes)[^0-9万千.+]{0,6}(\d+)[)）条篇\s]*$/i);
  const rows = [];
  for (const card of feed.querySelectorAll('section.note-item')) {
    const anchor = card.querySelector('a.cover[href]') || card.querySelector('a.title[href]');
    if (!anchor) continue;
    rows.push({
      id: anchor.pathname.split('/').at(-1), href: anchor.href, index: Number(card.dataset.index),
      title: card.querySelector('.title')?.innerText?.trim() || '',
      author: card.querySelector('.author .name')?.innerText?.trim() || '',
      video: !!card.querySelector('.play-icon,.video-icon,[class*="video-icon"]')
    });
  }
  const more = feed.nextElementSibling?.innerText || '';
  const end = /没有更多|暂无更多|到底了|已到达底部|已经到底|no more|THE END|全部加载完成/i.test(more)
    || !!feed.parentElement.querySelector('.end-container,.end-of-list');
  const scroll = document.scrollingElement;
  return { rows: rows.sort((a, b) => a.index - b.index), expected: count ? Number(count[1]) : null,
    bottom: scroll.scrollHeight - scroll.scrollTop - innerHeight < 10, end };
}

async function readNote(page, card, responses, pause, guard) {
  const info = await page.evaluate(() => {
    const root = document.querySelector('#noteContainer');
    const content = root?.querySelector('.note-content');
    if (!content) return null;
    const text = selector => root.querySelector(selector)?.innerText?.trim() || '';
    const fraction = root.querySelector('.fraction')?.textContent?.match(/\d+\s*\/\s*(\d+)/);
    const collapsed = [...content.querySelectorAll('button,span,a')].some(el => el.getClientRects().length
      && /^(展开|展开全文|更多内容|Read more)$/i.test(el.innerText.trim()));
    return {
      title: text('#detail-title'), body: text('#detail-desc'), author: text('.author-container .name'),
      video: !!root.querySelector('video,.video-container'), count: fraction ? Number(fraction[1]) : null, collapsed
    };
  });
  check(info, 'unavailable');
  check(!info.collapsed);
  info.title ||= card.title;
  info.author ||= card.author;
  const slides = () => page.locator('#noteContainer .swiper-slide:not(.swiper-slide-duplicate)').evaluateAll(elements =>
    elements.map(el => {
      const img = el.querySelector('.note-slider-img img') || el.querySelector('img');
      if (!img?.currentSrc || !img.complete || !img.naturalWidth) return null;
      return { href: img.currentSrc, width: img.naturalWidth, height: img.naturalHeight };
    }));
  const photos = await slides();
  const video = info.video || (card.video && photos.length === 0);
  const images = [];
  if (!video) {
    check(photos.length && photos.length <= 20 && (info.count === null || info.count === photos.length));
    const refresh = async () => {
      const next = await slides();
      check(photos.length === next.length);
      for (const [i, slide] of next.entries()) photos[i] ||= slide;
    };
    if (photos.includes(null)) {
      await pause(1300);
      await refresh();
    }
    if (photos.includes(null)) {
      const media = page.locator('#noteContainer .media-container').first();
      await media.hover({ timeout: 2200 });
      const button = media.locator('.arrow-controller.right,.swiper-button-next,.right-arrow').filter({ visible: true }).first();
      for (let i = 1; i < photos.length && photos.includes(null); i++) {
        await guard(page);
        if (!await button.isVisible()) break;
        await button.click({ timeout: 2500 });
        await pause(760);
        await refresh();
      }
    }
    let total = 0;
    for (const photo of photos) {
      const response = photo && responses.get(photo.href);
      check(response?.ok());
      const headers = response.headers();
      const size = Number(headers['content-length'] ?? 0);
      check(size >= 0 && size <= maxImage);
      const bytes = await response.body();
      total += bytes.length;
      check(total <= maxGallery);
      images.push(image(bytes, photo.width, photo.height, headers['content-type']?.split(';')[0]));
    }
  }
  return note(card.id, new URL(card.href).origin, info, video, images);
}

export async function openRednote(options) {
  const { snapshotDir, signal } = options;
  const source = await safe(() => snapshotDir ? snapshot(snapshotDir, signal) : browser(options), signal)();
  return {
    account: source.account,
    list: safe(source.list, signal),
    read: safe(source.read, signal),
    close: source.close
  };
}
