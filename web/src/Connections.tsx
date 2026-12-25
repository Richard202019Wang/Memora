import { SyncActivity } from './SyncActivity';
import { useEffect, useRef, useState } from 'react';
import { language, read, text, write } from './client';
import { Icon } from './Organizer';
import { label } from './ReaderControls';
import {
  inventoryGap,
  running,
  sourceHref,
  sourceName,
  staleSync,
  type Connector,
  type Source,
} from './connectors';

const endpoint = '/api/v1/connectors';
type Pairing = { code: string; expiresAt: string };

function presentation(provider: string) {
  const bookmark = 'M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-5-7 5z';
  switch (provider) {
    case 'rednote':
      return {
        path: bookmark,
        about: label(
          'Save visible posts with photos and links. Videos include a description and link only.',
          '保存网页可见的图文和原文链接。视频只保留简介和链接。',
        ),
        prompt: label(
          'Sign in through Chrome or choose a local archive when prompted.',
          '按提示通过 Chrome 登录，或选择本地存档。',
        ),
        photos: true,
      };
    case 'bookmarks':
      return {
        path: 'M3 4h18v16H3zM3 9h18M15 9v7l-2.5-2L10 16V9M6 6.5h.2M9 6.5h.2',
        about: label(
          'Import HTTPS links from a Chrome or Safari bookmarks HTML export.',
          '从 Chrome 或 Safari 导出的书签 HTML 文件中导入 HTTPS 链接。',
        ),
        prompt: label(
          'Enter the path to your exported bookmarks HTML file. Manual sync reads this same file again.',
          '按提示输入导出的书签 HTML 文件路径。手动同步会重新读取同一文件。',
        ),
        manual: true,
        skipped: (count: string) =>
          label(
            `Skipped ${count} unsupported or sensitive links in the bookmarks file.`,
            `已跳过书签文件中 ${count} 条不支持或含敏感参数的链接。`,
          ),
      };
    case 'github':
      return {
        path: 'M12 2.5l3 6.2 6.8 1-4.9 4.8 1.1 6.9-6-3.2-6 3.2 1.1-6.9-4.9-4.8 6.8-1z',
        about: label(
          'Save publicly visible starred repositories from GitHub.',
          '保存 GitHub 上公开可见的星标仓库。',
        ),
        prompt: label(
          'Enter your public GitHub username when prompted.',
          '按提示输入公开的 GitHub 用户名。',
        ),
      };
    default:
      return {
        path: bookmark,
        about: label('Import saved items with a link to the original.', '导入收藏并保留原文链接。'),
        prompt: label('Follow the prompts to finish setup.', '按提示完成设置。'),
      };
  }
}

export function useConnections(visible: boolean) {
  const [items, setItems] = useState<Connector[]>();
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const previous = useRef<Connector[]>([]);
  useEffect(() => {
    const abort = new AbortController();
    let timer: number;
    async function load() {
      try {
        const next = await read<Connector[]>(
          endpoint,
          AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]),
        );
        if (abort.signal.aborted || !Array.isArray(next)) return;
        if (
          next.some((item) =>
            previous.current.some(
              (old) => old.provider === item.provider && old.imported !== item.imported,
            ),
          )
        ) {
          document.dispatchEvent(new Event('memora:refresh'));
        }
        previous.current = next;
        setItems(next);
        setFailed(false);
      } catch {
        if (!abort.signal.aborted) setFailed(true);
      } finally {
        if (!abort.signal.aborted) {
          if (visible) timer = window.setTimeout(load, 4000);
          else if (previous.current.some(running)) timer = window.setTimeout(load, 15000);
          else if (previous.current.some((c) => c.connected && c.intervalMinutes > 0))
            timer = window.setTimeout(load, 60000);
        }
      }
    }
    void load();
    const wake = () => {
      if (!document.hidden) setVersion((n) => n + 1);
    };
    document.addEventListener('visibilitychange', wake);
    return () => {
      document.removeEventListener('visibilitychange', wake);
      clearTimeout(timer);
      abort.abort();
    };
  }, [visible, version]);
  return { items, failed, reload: () => setVersion((n) => n + 1) };
}

export function SourceFilter({
  providers,
  value,
  change,
}: {
  providers: Connector[];
  value: string;
  change: (value: string) => void;
}) {
  const options = new Map([
    ['imported', label('All sources', '全部平台')],
    ...providers.map((p): [string, string] => [p.provider, sourceName(p.provider, language, p.name)]),
  ]);
  const names = new Map([
    ['bookmarks', label('Bookmarks', '书签')],
    ['github', 'GitHub'],
  ]);
  return (
    <label className="type-filter source-filter" data-selected={value !== 'imported'}>
      <Icon name="link" />
      <span>{names.get(value) ?? options.get(value) ?? sourceName(value, language)}</span>
      <Icon name="down" />
      <select
        aria-label={label('Note source', '笔记来源')}
        value={value}
        onChange={(e) => {
          if (e.target.value === '#youtube') location.hash = '#youtube';
          else if (e.target.value === '#connections') location.hash = '#connections';
          else change(e.target.value);
        }}
      >
        {[...options].map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
        <option value="#youtube">YouTube</option>
        <option value="#connections">{label('Manage connections…', '管理关联账号…')}</option>
      </select>
    </label>
  );
}

export function Origin({ source }: { source: Source }) {
  const href = sourceHref(source);
  return (
    <div className="note-origin">
      <span>
        <Icon name="link" />
        {sourceName(source.provider, language)}
        {source.author && <bdi>{source.author}</bdi>}
      </span>
      {href && (
        <a href={href} target="_blank" rel="noopener noreferrer nofollow">
          {source.kind === 'video'
            ? label('View video', '查看视频')
            : label('View original', '查看原文')}
          <Icon name="open" />
        </a>
      )}
    </div>
  );
}

function PaperTrail() {
  return (
    <svg viewBox="0 0 204 116" className="paper-trail" aria-hidden="true">
      <g transform="rotate(-14 56 59)">
        <rect x="22" y="18" width="66" height="83" fill="#ffdf50" rx="6" />
        <path
          d="M36 44h35M36 55h38M36 66h29M36 77h16"
          fill="none"
          stroke="#a4740c"
          strokeWidth="2.3"
          strokeLinecap="round"
        />
      </g>
      <g transform="rotate(11 125 60)">
        <rect x="86" y="16" width="89" height="88" fill="#fff" stroke="#ddd9cf" rx="5" />
        <path fill="#e3dbff" d="M95 25h71v58H95z" />
        <circle cx="145" cy="41" r="10" fill="#fffcef" />
        <path fill="#9b88d5" d="M95 57l15-13 39 39H95z" />
        <path fill="#504370" d="M105 83l61-37v37z" />
        <path fill="#f7815c" d="M98 14q8-5 16 0v27l-8-6-8 6z" />
      </g>
      <path
        d="M186 17l8-8m-6 20 11-2M13 60l-9-4"
        stroke="#292824"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Connections({ items, failed, reload }: ReturnType<typeof useConnections>) {
  return (
    <section id="connections-page">
      <a className="back-notes" href="#notes">
        <Icon name="back" />
        {text('heading')}
      </a>
      <div className="connections-title">
        <div>
          <h1 tabIndex={-1} autoFocus>
            {label('Connected accounts', '关联账号')}
          </h1>
          <p>
            {label(
              'Import your saves or browse a linked YouTube playlist.',
              '导入你的收藏，或查看关联的 YouTube 播放列表。',
            )}
          </p>
        </div>
        <PaperTrail />
      </div>
      {failed ? (
        <p role="alert">
          {text('offline')}{' '}
          <button type="button" onClick={reload}>
            {text('refresh')}
          </button>
        </p>
      ) : !items ? (
        <p role="status">{text('loading')}</p>
      ) : (
        !items.length && <p>{label('No connections available.', '暂无可用的关联服务。')}</p>
      )}
      <a className="yt-entry" href="#youtube">
        <span aria-hidden="true">▶</span>
        <div><strong>YouTube</strong><p>{label('Connect a playlist or browse synced videos', '关联播放列表或查看已同步的视频')}</p></div>
        <Icon name="open" />
      </a>
      {items?.map((item) => (
        <Connection
          key={item.provider}
          item={item}
          installed={items.some((c) => c.connected)}
          reload={reload}
        />
      ))}
    </section>
  );
}

function statusName(status: Connector['status']) {
  return {
    disconnected: label('Not connected', '未关联'),
    idle: label('Connected', '已关联'),
    queued: label('Queued', '等待同步'),
    syncing: label('Syncing', '同步中'),
    partial: label('Partial sync', '部分同步'),
    complete: label('Synced', '同步完成'),
    login: label('Sign in required', '需要登录'),
    verification: label('Verification required', '需要验证'),
    'wrong-account': label('Account mismatch', '账号不匹配'),
    network: label('Connection interrupted', '网络或服务中断'),
    error: label('Sync interrupted', '同步中断'),
  }[status];
}

function syncHint(status: Connector['status']) {
  switch (status) {
    case 'queued':
      return label(
        'Waiting for the local helper. Keep it running on your Mac.',
        '等待 Mac 上的同步助手，请保持助手运行。',
      );
    case 'syncing':
      return label(
        'You can leave this page. New notes will appear on your board.',
        '可以离开此页，新笔记会陆续出现在灵感板。',
      );
    case 'verification':
      return label(
        'Select Sync now to reopen Chrome, then complete verification on the official site on your Mac.',
        '点击“立即同步”重新打开 Chrome，再在 Mac 上的官网窗口完成验证。',
      );
    case 'login':
      return label(
        'Select Sync now to reopen Chrome, then sign in on the official site on your Mac.',
        '点击“立即同步”重新打开 Chrome，再在 Mac 上的官网窗口登录。',
      );
    case 'wrong-account':
      return label(
        'Disconnect and pair again using the original account on your Mac.',
        '请先断开连接，然后在 Mac 上使用原先关联的账号重新配对。',
      );
    case 'error':
      return label(
        'Check the helper on your Mac, then retry. Saved notes are safe.',
        '请检查 Mac 上的同步助手，然后重试。已保存的笔记不受影响。',
      );
    default:
      return '';
  }
}

function localTime(instant: string) {
  return new Date(instant).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' });
}

function Connection({
  item,
  installed,
  reload,
}: {
  item: Connector;
  installed: boolean;
  reload: () => void;
}) {
  const [pairing, setPairing] = useState<Pairing>();
  const [confirm, ask] = useState(false);
  const [busy, wait] = useState(false);
  const [failed, fail] = useState(false);
  const provider = sourceName(item.provider, language, item.name);
  const view = presentation(item.provider);
  const base = endpoint + '/' + encodeURIComponent(item.provider);
  const stale = staleSync(item);
  const pending = running(item);
  const gap = inventoryGap(item);
  const status = stale ? 'error' : item.status;
  const hint = syncHint(status);
  const count = (n: number) => n.toLocaleString(language);
  useEffect(() => {
    if (!pairing) return;
    if (item.connected) {
      setPairing(undefined);
      return;
    }
    const timer = window.setTimeout(
      () => setPairing(undefined),
      Math.max(0, Date.parse(pairing.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [item.connected, pairing]);
  async function update(method: string, action = '', data?: unknown) {
    if (busy) return;
    wait(true);
    fail(false);
    try {
      const result = await write(base + action, method, data);
      if (!result.ok) throw Error();
      setPairing(action === '/pair' ? await result.json() : undefined);
      ask(false);
      reload();
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  return (
    <article className="connection" aria-label={provider} data-provider={item.provider}>
      <div className="connection-head">
        <div className="connection-emblem" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          >
            <path d={view.path} />
          </svg>
        </div>
        <div>
          <h2>{provider}</h2>
          <span
            className="connection-state"
            role="status"
            data-linked={item.connected}
            data-active={pending}
          >
            {pairing && !item.connected
              ? label('Waiting for pairing', '等待配对')
              : statusName(status)}
          </span>
        </div>
        {item.connected ? (
          <button
            type="button"
            className="sync-button"
            disabled={busy || pending}
            onClick={() => update('POST', '/sync')}
          >
            {pending ? statusName(item.status) : label('Sync now', '立即同步')}
          </button>
        ) : (
          !pairing && (
            <button
              type="button"
              className="sync-button"
              disabled={busy}
              onClick={() => update('POST', '/pair')}
            >
              <Icon name="plus" />
              {label('Connect', '关联账号')}
            </button>
          )
        )}
      </div>
      {!item.connected && <p className="connection-copy">{view.about}</p>}
      {pairing && !item.connected && (
        <div className="pairing">
          <h3>{label('Pair on your Mac', '在 Mac 上配对')}</h3>
          <ol>
            <li>
              {label(
                'Open Connect Sources.command in the Memora folder and choose 1, or run this in Terminal',
                '在 Memora 目录双击 Connect Sources.command 并选择 1，或在该目录的终端运行以下命令',
              )}
              <Copy
                value={installed ? 'cd connectors && npm start' : 'cd connectors && npm ci && npm start'}
              />
            </li>
            <li>
              {label(
                'Enter this private code at the hidden prompt. Check the Memora account and type yes to confirm.',
                '在终端提示时输入一次性配对码，输入时不会显示字符。核对 Memora 账号后输入 yes 确认，请勿分享配对码。',
              )}
              <Copy value={pairing.code} />
              <small>
                {label('Expires', '有效期至')} {localTime(pairing.expiresAt)}
              </small>
            </li>
            <li>{view.prompt}</li>
          </ol>
          <button type="button" disabled={busy} onClick={() => update('DELETE')}>
            {label('Cancel pairing', '取消配对')}
          </button>
        </div>
      )}
      {(item.connected || item.imported > 0) && (
        <div className="connection-summary">
          <dl className={view.photos || item.images ? undefined : 'link-counts'}>
            <div>
              <dt>{label('Notes saved', '已保存笔记')}</dt>
              <dd>{count(item.imported)}</dd>
            </div>
            {(view.photos || item.images > 0) && (
              <div>
                <dt>{label('Images', '图片')}</dt>
                <dd>{count(item.images)}</dd>
              </div>
            )}
            <div>
              <dt>{label('Last full scan', '上次全量扫描')}</dt>
              <dd>
                {item.expected == null && !item.scanned ? '—' : count(item.scanned)}
                {item.expected != null && <small> / {count(item.expected)}</small>}
              </dd>
            </div>
          </dl>
          {!pending && gap != null && gap > 0 && (
            <p>
              {view.skipped?.(count(gap)) ??
                label(
                  `${count(gap)} items were missing from the visible list. Their availability is unknown.`,
                  `来源列表有 ${count(gap)} 条未显示，暂时无法确认是否仍可访问。`,
                )}
            </p>
          )}
          {item.failed > 0 && (
            <p className="error">
              {label(`${count(item.failed)} failed to import.`, `导入失败 ${count(item.failed)} 条`)}
            </p>
          )}
          {hint && <p>{hint}</p>}
          {item.lastSync && (
            <p>
              {label('Last sync', '上次同步')} · {localTime(item.lastSync)}
            </p>
          )}
        </div>
      )}
      {item.connected && (
        <>
          {view.manual ? (
            <p className="sync-frequency">
              {label(
                'Manual sync reads the same file. Replace it with a fresh export to import new bookmarks.',
                '手动同步会重新读取同一文件。用最新导出的文件替换原文件，即可导入新书签。',
              )}
            </p>
          ) : (
            <label className="sync-frequency">
              <span>{label('Auto-sync', '自动同步')}</span>
              <select
                value={item.intervalMinutes}
                disabled={busy}
                onChange={(e) => update('PUT', '', { intervalMinutes: Number(e.target.value) })}
              >
                <option value="0">{label('Off', '关闭')}</option>
                <option value="30">{label('Every 30 minutes', '每 30 分钟')}</option>
                <option value="60">{label('Hourly', '每小时')}</option>
                <option value="360">{label('Every 6 hours', '每 6 小时')}</option>
                <option value="1440">{label('Daily', '每天')}</option>
              </select>
            </label>
          )}
          <SyncActivity
            activity={item.activity}
            manual={!item.intervalMinutes}
            busy={pending}
            helperOffline={!item.lastSeen || Date.now() - Date.parse(item.lastSeen) > 120000}
          />
          <div className="connection-foot">
            <div>
              <p>
                {label(
                  'Keep your Mac awake and the helper running during sync.',
                  '同步期间请保持 Mac 唤醒且同步助手正在运行。',
                )}
              </p>
              {item.lastSeen && (
                <p>
                  {label('Helper last seen', '助手上次在线')} · {localTime(item.lastSeen)}
                </p>
              )}
            </div>
            {!confirm && (
              <button type="button" disabled={busy} onClick={() => ask(true)}>
                {label('Disconnect', '断开连接')}
              </button>
            )}
          </div>
          {/^[a-z][a-z0-9-]*$/.test(item.provider) && (
            <details className="helper-resume">
              <summary>{label('Restart the local helper', '重新启动同步助手')}</summary>
              <p>
                {label(
                  'Choose this source in Connect Sources.command, or run the command below from the Memora folder.',
                  '打开 Connect Sources.command 并选择对应来源，或在 Memora 目录的终端运行以下命令。',
                )}
              </p>
              <Copy value={'cd connectors && npm start -- --resume ' + item.provider} />
            </details>
          )}
          {confirm && (
            <div className="connection-confirm">
              <p>
                {label(
                  `Stop syncing ${provider}? Your saved notes and images will stay on your board.`,
                  `确定停止同步${provider}吗？已保存的笔记和图片会保留在灵感板。`,
                )}
              </p>
              <button type="button" disabled={busy} onClick={() => ask(false)}>
                {text('cancel')}
              </button>
              <button type="button" disabled={busy} onClick={() => update('DELETE')}>
                {label('Disconnect', '断开连接')}
              </button>
            </div>
          )}
        </>
      )}
      {failed && (
        <p role="alert">{label('Could not save this change. Try again.', '未能保存改动，请重试。')}</p>
      )}
    </article>
  );
}

function Copy({ value }: { value: string }) {
  const [state, set] = useState<'copied' | 'manual'>();
  return (
    <div className="connection-code">
      <code>{value}</code>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            set('copied');
          } catch {
            set('manual');
          }
        }}
      >
        {state === 'copied'
          ? label('Copied', '已复制')
          : state === 'manual'
            ? label('Select to copy', '请手动复制')
            : label('Copy', '复制')}
      </button>
    </div>
  );
}
