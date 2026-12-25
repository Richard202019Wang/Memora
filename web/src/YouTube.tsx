import { SyncActivity } from './SyncActivity';
import type { Activity } from './connectors';
import { useEffect, useState } from 'react';
import { language, read, write } from './client';
import { Icon } from './Organizer';
import { label } from './ReaderControls';

const api = '/api/v1/youtube';
type Video = { id: string; title: string; author: string; description: string };
type Library = {
  activity?: Activity | null;
  configured: boolean;
  connected: boolean;
  playlists: { id: string; title: string }[];
  selected: string | null;
  minutes: number;
  syncing: boolean;
  synced: string | null;
  problem: string;
  unavailable: number;
  total: number;
  matches: number;
  videos: Video[];
};

function message(code: string) {
  const hints: Record<string, string> = {
    login: label(
      'Authorization expired. Disconnect and reconnect YouTube.',
      '授权已失效，请断开后重新关联 YouTube。',
    ),
    missing: label('This playlist is unavailable. Choose another.', '此播放列表不可用，请另选一个。'),
    disabled: label(
      'Enable YouTube Data API v3 in Google Cloud, then select Sync now.',
      '请在 Google Cloud 启用 YouTube Data API v3 后选择“立即同步”。',
    ),
    denied: label('Check your YouTube permissions and API settings.', '请检查 YouTube 权限和 API 配置。'),
    network: label('Could not reach YouTube. Check your connection.', '暂时无法连接 YouTube，请检查网络。'),
    quota: label(
      'YouTube request limit reached. Retry later. Automatic sync retries after a day.',
      '已达 YouTube 请求上限，请稍后再同步，自动模式会在一天后重试。',
    ),
    partial: label(
      'The list was incomplete. No partial results were saved.',
      '列表不完整，本次结果未保存。',
    ),
    expired: label('The connection request expired. Start again.', '关联请求已失效，请重试。'),
    cancelled: label('Authorization cancelled.', '已取消授权。'),
    failed: label(
      'Could not connect. Check your Google settings and try again.',
      '关联失败，请检查 Google 配置后重试。',
    ),
    revoke: label(
      'Local data removed. Remove access in your Google Account as well.',
      '本地数据已移除，请同时在 Google 账号中撤销授权。',
    ),
  };
  return (
    code && (hints[code] ?? label('Could not refresh. Try again later.', '暂时无法刷新，请稍后重试。'))
  );
}

function Privacy() {
  return (
    <div className="yt-policy">
      <strong>{label('Privacy & permissions', '隐私与权限')}</strong>
      <p>
        {label(
          'Memora uses YouTube API Services to read your playlists and show titles, channels, descriptions and original links. It keeps the list in memory for up to 24 hours and stores the encrypted authorization, playlist setting and the last 10 sync summaries locally. No ads, AI processing or sharing with other services.',
          'Memora 通过 YouTube API 只读访问播放列表，展示标题、频道、简介和原链接。列表只在内存保留最多 24 小时，加密授权、列表设置与最近 10 次同步摘要保存在本机。不投放广告，不提交给 AI 或其他服务。',
        )}
      </p>
      <p>
        {label(
          'A session cookie identifies your account. Disconnect to remove local access and the list, or revoke access in Google. Contact the operator of this Memora installation for privacy questions.',
          '通过会话 Cookie 识别账号。断开即可移除本地授权和列表，也可在 Google 撤销访问。如有隐私问题，请联系本机 Memora 管理员。',
        )}
      </p>
      <div>
        <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">
          {label('YouTube Terms', 'YouTube 条款')}
        </a>
        <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">
          {label('Google Privacy', 'Google 隐私政策')}
        </a>
        <a href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">
          {label('Manage Google access', '管理 Google 授权')}
        </a>
      </div>
    </div>
  );
}

export function YouTube() {
  const [s, set] = useState<Library>();
  const [query, search] = useState('');
  const [offset, page] = useState(0);
  const [version, reload] = useState(0);
  const [busy, wait] = useState(false);
  const [consent, agree] = useState(false);
  const [notice, report] = useState(() => new URLSearchParams(location.search).get('youtube') ?? '');
  const [playlist, choose] = useState('');
  const [frequency, schedule] = useState<number>();
  const local = location.origin === 'http://127.0.0.1:8080';
  useEffect(() => {
    if (new URLSearchParams(location.search).has('youtube')) history.replaceState(null, '', '/#youtube');
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function load() {
      try {
        const next = await read<Library>(
          api + '?' + new URLSearchParams({ q: query, offset: String(offset) }),
          AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        );
        if (controller.signal.aborted) return;
        if (offset > 0 && offset >= next.matches) page(0);
        set(next);
        timer = window.setTimeout(load, next.syncing ? 1200 : 60000);
      } catch {
        if (!controller.signal.aborted) report('error');
      }
    }
    timer = window.setTimeout(load, query ? 250 : 0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [version, query, offset]);
  const selected = playlist || s?.selected || '';
  const minutes = frequency ?? s?.minutes ?? 30;
  async function action(method: string, path = '', data?: unknown) {
    wait(true);
    report('');
    try {
      const response = await write(api + path, method, data, 22000);
      if (!response.ok) throw new Error();
      if (path.startsWith('/authorize')) {
        const { url } = await response.json();
        if (new URL(url).origin !== 'https://accounts.google.com') throw new Error();
        location.assign(url);
        return;
      }
      set(undefined);
      choose('');
      schedule(undefined);
      search('');
      page(0);
      agree(false);
      if (method === 'DELETE' && !(await response.json()).revoked) report('revoke');
      reload((n) => n + 1);
    } catch {
      report('error');
    } finally {
      wait(false);
    }
  }
  return (
    <section id="youtube">
      <a className="back-notes" href="#connections">
        <Icon name="back" />
        {label('Connected accounts', '关联账号')}
      </a>
      <div className="yt-heading">
        <span aria-hidden="true">▶</span>
        <h1>YouTube</h1>
      </div>
      {(notice || s?.problem) && (
        <p role="alert">
          {message(notice || s!.problem)}{' '}
          <button
            onClick={() => {
              report('');
              reload((n) => n + 1);
            }}
          >
            {label('Refresh view', '刷新页面')}
          </button>
        </p>
      )}
      {!s ? (
        !notice && <p role="status">{label('Loading…', '加载中…')}</p>
      ) : !s.connected ? (
        <article className="connection">
          <h2>{label('Bring a playlist to Memora', '把播放列表带到 Memora')}</h2>
          <p className="connection-copy">
            {label(
              'Pick a playlist you created, including a private one. Save a video on your phone and it will appear here after the next sync. Watch Later and watch history are unavailable.',
              '选择自己创建的播放列表，私密列表也可以。手机上新收藏的视频会在下次同步后显示在这里。不支持“稍后观看”和观看历史。',
            )}
          </p>
          <Privacy />
          {!s.configured ? (
            <p>
              {label(
                'Configure a Google web client on the server first.',
                '请先在服务器配置 Google 网页客户端。',
              )}
            </p>
          ) : !local ? (
            <p>
              {label(
                'Connect on your Mac at http://127.0.0.1:8080/#youtube first.',
                '请先在 Mac 上打开 http://127.0.0.1:8080/#youtube 关联账号。',
              )}
            </p>
          ) : (
            <>
              <label className="yt-consent">
                <input type="checkbox" checked={consent} onChange={(e) => agree(e.target.checked)} />
                {label(
                  'I agree to the privacy notice and YouTube Terms of Service.',
                  '我同意以上隐私说明和 YouTube 服务条款。',
                )}
              </label>
              <button
                className="sync-button"
                disabled={busy || !consent}
                onClick={() => action('POST', '/authorize?consent=true')}
              >
                {label('Connect YouTube', '关联 YouTube')}
              </button>
            </>
          )}
        </article>
      ) : (
        <>
          <div className="connection">
            <div className="yt-controls">
              <label>
                {label('Playlist', '播放列表')}
                <select
                  disabled={s.syncing || busy}
                  value={selected}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="" disabled>
                    {label('Choose a playlist', '选择播放列表')}
                  </option>
                  {s.playlists.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {label('Sync', '同步频率')}
                <select
                  disabled={s.syncing || busy}
                  value={minutes}
                  onChange={(e) => schedule(Number(e.target.value))}
                >
                  <option value={0}>{label('Manual', '手动')}</option>
                  {[30, 60, 360, 1440].map((n) => (
                    <option key={n} value={n}>
                      {n === 30
                        ? label('Every 30 min', '每 30 分钟')
                        : label('Every ' + n / 60 + 'h', '每 ' + n / 60 + ' 小时')}
                    </option>
                  ))}
                </select>
              </label>
              {selected &&
              s.playlists.some((p) => p.id === selected) &&
              (selected !== s.selected || minutes !== s.minutes) ? (
                <button
                  className="sync-button"
                  disabled={busy || s.syncing}
                  onClick={() => action('PUT', '', { playlist: selected, minutes })}
                >
                  {label('Save & sync', '保存并同步')}
                </button>
              ) : (
                <button
                  className="sync-button"
                  disabled={busy || s.syncing}
                  onClick={() => action('POST', '/sync')}
                >
                  {s.syncing ? label('Syncing…', '同步中…') : label('Sync now', '立即同步')}
                </button>
              )}
            </div>
            <p role="status" className="connection-copy">
              {s.syncing
                ? label('Checking YouTube…', '正在读取 YouTube…')
                : s.problem && !s.synced
                  ? null
                  : !s.playlists.length
                  ? label(
                      'Create a regular playlist in YouTube, then sync.',
                      '请在 YouTube 中创建普通播放列表后同步。',
                    )
                  : !s.selected
                    ? label('Choose a playlist and save to begin.', '请选择播放列表并保存。')
                    : s.synced
                      ? label('Last sync · ', '上次同步 · ') + new Date(s.synced).toLocaleString(language)
                      : label('Sync to load videos.', '请同步以获取视频。')}
              {s.unavailable > 0 &&
                label(
                  ' · Unavailable videos: ' + s.unavailable,
                  ' · 不可用视频 ' + s.unavailable + ' 个',
                )}
            </p>
            {s.selected && (
              <SyncActivity activity={s.activity} manual={!s.minutes} busy={s.syncing} videos />
            )}
          </div>
          {s.selected && (
            <div className="yt-list">
              <h2>
                {label('Videos', '视频')} <small>{s.total}</small>
              </h2>
              <input
                type="search"
                aria-label={label('Search videos', '搜索视频')}
                placeholder={label('Search titles, channels or descriptions', '搜索标题、频道或简介')}
                maxLength={200}
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  page(0);
                }}
              />
              {!s.matches && !s.syncing && (
                <p>
                  {query
                    ? label('No matches', '未找到匹配的视频')
                    : label('No videos to show yet.', '暂无视频。')}
                </p>
              )}
              {s.videos.map((v) => (
                <a
                  key={v.id}
                  href={'https://www.youtube.com/watch?v=' + v.id}
                  target="_blank"
                  rel="noreferrer"
                >
                  <span aria-hidden="true">▶</span>
                  <div>
                    <small>{v.author}</small>
                    <strong>{v.title}</strong>
                    <p>{v.description}</p>
                  </div>
                  <Icon name="open" />
                </a>
              ))}
              {s.matches > 20 && (
                <div className="yt-pages">
                  <button disabled={!offset} onClick={() => page(offset - 20)}>
                    {label('Previous', '上一页')}
                  </button>
                  {offset + 1}–{Math.min(offset + 20, s.matches)} / {s.matches}
                  <button disabled={offset + 20 >= s.matches} onClick={() => page(offset + 20)}>
                    {label('Next', '下一页')}
                  </button>
                </div>
              )}
            </div>
          )}
          <Privacy />
          <button
            className="yt-disconnect"
            disabled={busy}
            onClick={() => {
              if (
                confirm(
                  label(
                    'Remove the list and revoke access? Other Google grants for this project may also be revoked.',
                    '移除列表并撤销授权？同一项目的其他 Google 授权也可能被撤销。',
                  ),
                )
              )
                void action('DELETE');
            }}
          >
            {label('Disconnect YouTube', '断开 YouTube')}
          </button>
        </>
      )}
    </section>
  );
}
