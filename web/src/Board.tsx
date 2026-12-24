import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import type { Note } from './types';
import { language, photoTitle, text, read, write, endpoint } from './client';
import { filePath } from './attachments';
import { PhotoStatus } from './Photo';
import { Icon, ReminderCenter, TypeFilter, useCustomTypes } from './Organizer';
import { purposeName } from './organization';
import { tasks } from './files';
import { Batch } from './Batch';
import { Reader, Editor } from './Editor';
import { SourceFilter } from './Connections';
import { sourceName, type Connector } from './connectors';
import { Glyph, label } from './ReaderControls';
import { Places } from './PrivateMap';

type Page = { notes: Note[]; more: boolean };
const filters = {
  all: 'allNotes',
  favorites: 'favorites',
  photos: 'photos',
  text: 'written',
  voice: 'voiceFilter',
};
type Filter = keyof typeof filters;
const timeFormat = {
  en: new Intl.DateTimeFormat('en', { dateStyle: 'medium' }),
  zh: new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium' }),
};

function Tile({ note, open, toggle }: { note: Note; open: () => void; toggle: () => Promise<void> }) {
  const [failed, setFailed] = useState(false);
  const [busy, wait] = useState(false);
  const title = photoTitle(note);
  const files = note.attachments ?? [];
  const cover = files.find((item) => item.cover);
  const info =
    files.length > 1
      ? files.length + (language === 'zh' ? ' 个附件' : ' attachments')
      : files
          .map(
            (f) =>
              ({
                pdf: 'PDF',
                web: language === 'zh' ? '网页快照' : 'Article',
                audio: language === 'zh' ? '录音' : 'Recording',
                image: '',
              })[f.kind],
          )
          .join('');
  const content =
    note.content.trim() ||
    files.find((a) => a.kind === 'web')?.photoDescription ||
    files
      .filter((a) => a.kind !== 'image' && a.name !== title)
      .map((a) => a.name)
      .join(' · ') ||
    '';
  const items = tasks(content);
  const date = (
    <time dateTime={note.createdAt}>
      {timeFormat[language].format(new Date(note.createdAt))}
      {note.source && (
        <span className="tile-purpose">{sourceName(note.source.provider, language)}</span>
      )}
      {note.purpose && note.purpose !== 'other' && (
        <span className="tile-purpose">{purposeName(note.purpose, language)}</span>
      )}
    </time>
  );
  const pending = note.analysisStatus !== 'ready' && ['Photo', '照片'].includes(note.title);
  const kind = note.voice ? 'voice' : items ? 'checklist' : content.length < 85 ? 'short' : '';
  return (
    <div className="tile">
      {note.hasImage && !failed ? (
        <button
          type="button"
          className="collection-card photo-card"
          aria-label={title}
          onClick={open}
        >
          <span className={'card-cover' + (note.recognizedText ? ' document-cover' : '')}>
            <img
              alt=""
              loading="lazy"
              decoding="async"
              src={
                cover
                  ? filePath(note.id, cover.id) + '/thumbnail'
                  : endpoint + '/' + note.id + '/image'
              }
              onError={() => setFailed(true)}
            />
          </span>
          <span className="photo-caption">
            {!pending && <strong>{title}</strong>}
            <span className="photo-meta">
              {date}
              {info && <span className="attachment-summary">{info}</span>}
              <PhotoStatus status={note.analysisStatus} />
            </span>
          </span>
        </button>
      ) : (
        <button
          type="button"
          className={'collection-card text-note ' + kind}
          data-paper={note.voice || items ? undefined : note.id % 4}
          onClick={open}
        >
          {note.voice && (
            <span className="voice-label">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 5a3 3 0 1 1 6 0v7a3 3 0 1 1-6 0ZM5 11a7 7 0 0 0 14 0M12 18v4" />
              </svg>
              {text('voiceFilter')}
            </span>
          )}
          <strong>{title}</strong>
          {info && (
            <span className="attachment-summary">
              {info}
              {note.analysisStatus === 'pending' &&
                (language === 'zh' ? ' · 正在处理' : ' · Processing')}
              {note.analysisStatus === 'failed' &&
                (language === 'zh' ? ' · 需要重试' : ' · Check files')}
            </span>
          )}
          {items ? (
            <span className="text-excerpt tasks">
              {items.map((item, i) => (
                <span key={i} className={item.done ? 'done' : 'todo'}>
                  {item.label}
                </span>
              ))}
            </span>
          ) : (
            <span className="text-excerpt">{content.slice(0, 350)}</span>
          )}
          {date}
        </button>
      )}
      <button
        className="favorite"
        type="button"
        data-id={note.id}
        aria-label={text('favoriteLabel') + ' · ' + title}
        aria-pressed={!!note.favorite}
        disabled={busy}
        onClick={async () => {
          wait(true);
          try {
            await toggle();
          } finally {
            wait(false);
          }
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 20 4.5 13C-2 6.5 7 0 12 7 17 0 26 6.5 19.5 13Z" />
        </svg>
      </button>
    </div>
  );
}

function useLayout(notes: Note[], grid: boolean, visible: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!visible) return;
    const root = ref.current!;
    const tiles = Array.from(root.querySelectorAll<HTMLElement>('.tile'));
    // Read all heights first. Keep newest-first DOM order even when photos finish loading late.
    function span(tile: HTMLElement, height: number, gap: number) {
      tile.style.gridRowEnd =
        grid && height && Number.isFinite(gap) ? 'span ' + Math.ceil((height + gap) / 4) : '';
    }
    const gap = () => parseInt(getComputedStyle(root).getPropertyValue('--row-space'), 10);
    const heights = tiles.map((tile) => tile.offsetHeight),
      initial = gap();
    const observer = new ResizeObserver((entries) => {
      const current = gap();
      for (const e of entries) span(e.target as HTMLElement, e.contentRect.height, current);
    });
    tiles.forEach((tile, i) => {
      span(tile, heights[i], initial);
      observer.observe(tile);
    });
    return () => observer.disconnect();
  }, [visible, grid, notes]);
  return ref;
}

type Selection = { mode: 'edit'; note?: Note } | { mode: 'read'; note: Note; history?: number[] };
type Props = {
  visible: boolean;
  places: boolean;
  query: string;
  clear: () => void;
  create: number;
  providers: Connector[];
};
export function Board({ visible, places, query, clear, create, providers }: Props) {
  const [selection, select] = useState<Selection>();
  const [grid, showGrid] = useState(() => localStorage.getItem('memora.view') !== 'list');
  const [purpose, setPurpose] = useState('');
  const [source, setSource] = useState('local');
  const scope = source === 'local' || !source ? source : 'imported';
  function switchSource(next: string) {
    if (next === source) return;
    setSource(next);
    size(20);
    show({ notes: [], more: false });
    report('loading');
  }
  const [filter, setFilter] = useState<Filter>('all');
  const [pageSize, size] = useState(20);
  const [page, show] = useState<Page>({ notes: [], more: false });
  const [status, report] = useState('loading');
  const [error, warn] = useState(false);
  const [busy, wait] = useState(true);
  const [revision, update] = useState(0);
  const custom = useCustomTypes(revision);
  const [savedId, saved] = useState<number>();
  const [notice, announce] = useState('');
  const refresh = () => update((v) => v + 1);
  const ref = useLayout(page.notes, grid, visible);
  function reset(next = scope) {
    clear();
    setFilter('all');
    setPurpose('');
    switchSource(next);
    size(20);
    refresh();
  }
  function edit(note?: Note) {
    saved(undefined);
    announce('');
    select({ mode: 'edit', note });
  }
  async function visit(id: number, history: number[] = []) {
    const target = await read<Note>(endpoint + '/' + id);
    if (!visible && !places) location.hash = '#notes';
    select({ mode: 'read', note: target, history });
  }
  useEffect(() => {
    document.dispatchEvent(new Event('memora:agenda'));
  }, [revision]);
  useLayoutEffect(() => {
    if (create) edit();
  }, [create]);
  useEffect(() => {
    size(20);
  }, [query]);
  useEffect(() => {
    document.addEventListener('memora:refresh', refresh);
    return () => document.removeEventListener('memora:refresh', refresh);
  }, []);
  useEffect(() => {
    if (!savedId) return;
    let active = true,
      timer: number;
    async function check() {
      let state = 'saved';
      try {
        const result = await read<{ status: string }>('/api/v1/assistant/readiness/' + savedId);
        if (!active) return;
        if (result.status === 'preparing') {
          timer = window.setTimeout(check, 2500);
          return;
        }
        if (result.status === 'ready') state = 'savedReady';
        if (result.status === 'failed') state = 'savedFailed';
      } catch {
        /* A saved note is still safe when indexing status is unavailable. */
      }
      if (active) announce(state);
    }
    announce('savedPreparing');
    void check();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [savedId]);
  const loaded = useRef({ filter, query, purpose, source, revision, pageSize: 0 });
  useLayoutEffect(() => {
    const controller = new AbortController();
    const prior = loaded.current;
    // A load-more request continues the current cursor. Polls and edits refresh the full visible window.
    const append =
      prior.filter === filter &&
      prior.purpose === purpose &&
      prior.source === source &&
      prior.query === query &&
      prior.revision === revision &&
      prior.pageSize < pageSize &&
      prior.pageSize > 0;
    let start = append ? page.notes : [];
    let timer: number;
    let interval = 5000;
    async function load() {
      const params = new URLSearchParams({ q: query.trim(), type: filter });
      if (purpose) params.set('purpose', purpose);
      if (source) params.set('source', source);
      const notes: Note[] = [...start];
      start = [];
      let more = false;
      try {
        do {
          if (notes.length) params.set('before', String(notes.at(-1)!.id));
          const result = await read<Page>(
            endpoint + '/browse?' + params,
            AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
          );
          if (controller.signal.aborted) return;
          notes.push(...result.notes);
          more = result.more && result.notes.length > 0;
        } while (more && notes.length < pageSize);
        loaded.current = { filter, query, purpose, source, revision, pageSize };
        show({ notes, more });
        report(notes.length ? '' : 'empty');
        if (notes.some((n) => n.analysisStatus === 'pending' || n.organized === false)) {
          timer = window.setTimeout(load, interval);
          interval = Math.min(60000, interval * 1.5);
        }
      } catch {
        if (!controller.signal.aborted) report('loadError');
      } finally {
        if (!controller.signal.aborted) wait(false);
      }
    }
    wait(true);
    timer = window.setTimeout(load, query ? 180 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [filter, purpose, source, query, pageSize, revision]);
  async function toggle(note: Note) {
    warn(false);
    try {
      const result = await write(endpoint + '/' + note.id + '/favorite', 'PUT', {
        favorite: !note.favorite,
      });
      if (!result.ok) throw new Error();
      refresh();
    } catch {
      warn(true);
    }
  }
  const filtered = !!(query.trim() || purpose || source !== scope || filter !== 'all');
  return (
    <>
      {places && <Places revision={revision} open={visit} />}
      <section id="workspace" hidden={!visible}>
        <div className="board-heading">
          <h1>
            <span>{text('heading')}</span>
            <svg aria-hidden="true" viewBox="0 0 145 15" fill="none">
              <path
                d="M2 12Q50 0 140 5Q92 4 37 13"
                stroke="#fa9339"
                strokeWidth="3.8"
                strokeLinecap="round"
              />
            </svg>
          </h1>
          <div className="filters">
            {(Object.keys(filters) as Filter[]).map((key) => (
              <button
                key={key}
                id={'filter-' + key}
                type="button"
                aria-pressed={key === filter}
                onClick={() => {
                  setFilter(key);
                  size(20);
                }}
              >
                {text(filters[key])}
              </button>
            ))}
          </div>
          <div className="view-switch">
            {['grid', 'list'].map((view, i) => (
              <button
                key={view}
                id={'view-' + view}
                type="button"
                aria-pressed={grid === (i === 0)}
                onClick={() => {
                  localStorage.setItem('memora.view', view);
                  showGrid(i === 0);
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="icon"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path
                    d={
                      i
                        ? 'M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1'
                        : 'M3 3h7v7H3zM3 14h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7z'
                    }
                  />
                </svg>
                <span className="sr-only">{text(view + 'View')}</span>
              </button>
            ))}
          </div>
          <Batch onRefresh={refresh} />
        </div>
        <div className="library-sections" role="group" aria-label={label('Library sections', '笔记分区')}>
          {([
            ['local', label('My notes', '我的笔记')],
            ['imported', label('Collections', '第三方收藏')],
            ['', label('All', '全部')],
          ] as const).map(([value, title]) => (
            <button key={value} data-scope={value || 'all'} type="button" aria-pressed={scope === value}
              onClick={() => switchSource(value)}>
              {title}
            </button>
          ))}
          <span>{label('Ask Memora searches all sources', '问笔记仍会搜索全部来源')}</span>
        </div>
        <div className="organize-bar">
          <TypeFilter
            value={purpose}
            custom={custom}
            change={(v) => {
              setPurpose(v);
              size(20);
            }}
          />
          {scope === 'imported' ? (
            <SourceFilter providers={providers} value={source} change={switchSource} />
          ) : (
            <a className="type-filter connect-shortcut" href="#connections">
              <Icon name="link" />{label('Sources', '关联账号')}
            </a>
          )}
          <a id="places-open" href="#places" aria-label={label('My map', '私人地图')}>
            <Glyph name="place" />
            <span>{label('My map', '私人地图')}</span>
          </a>
          <ReminderCenter open={(id) => visit(id)} visible={visible} />
        </div>
        <p id="favorite-error" role="alert">
          {error && text('favoriteError')}
        </p>
        <p id="collection-status" role="status">
          {text(notice)}
        </p>
        <div
          id="notes"
          ref={ref}
          data-view={grid ? 'grid' : 'list'}
          aria-live="polite"
          aria-busy={busy || undefined}
          className={status === 'empty' ? 'empty-library' : ''}
        >
          {status === 'empty' ? (
            <>
              <div className="index-cards" aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
              <h3>{filtered ? text('noMatches') : scope === 'imported' ? label('No saved items yet', '还没有第三方收藏') : text('noNotes')}</h3>
              <p>{filtered ? text('tryAnother') : scope === 'imported'
                ? label('Connect a source to bring your saves here.', '关联来源后，收藏会出现在这里。') : text('empty')}</p>
              <button type="button" onClick={() => {
                if (filtered) reset();
                else if (scope === 'imported') location.hash = '#connections';
                else edit();
              }}>
                {filtered ? text('clearFilters') : scope === 'imported' ? label('Connect a source', '关联来源') : text('emptyAction')}
              </button>
            </>
          ) : status ? (
            <p>{text(status)}</p>
          ) : (
            page.notes.map((note) => (
              <Tile
                key={note.id}
                note={note}
                open={() => select({ mode: 'read', note })}
                toggle={() => toggle(note)}
              />
            ))
          )}
        </div>
        <button
          id="more-notes"
          hidden={!!status || !page.more}
          type="button"
          disabled={busy}
          onClick={() => size(pageSize + 20)}
        >
          {text('more')}
        </button>
        <button
          id="refresh"
          type="button"
          hidden={status !== 'loadError'}
          disabled={busy}
          onClick={refresh}
        >
          {text('refresh')}
        </button>
      </section>
      {selection?.mode === 'edit' && (
        <Editor
          note={selection.note}
          close={() => select(undefined)}
          saved={(id) => {
            select(undefined);
            saved(id);
            reset(selection.note?.source?.provider ?? 'local');
          }}
        />
      )}
      {selection?.mode === 'read' && (
        <Reader
          key={selection.note.id}
          note={page.notes.find((n) => n.id === selection.note.id) ?? selection.note}
          custom={custom}
          open={(id) => visit(id, [...(selection.history ?? []), selection.note.id].slice(-24))}
          back={
            selection.history?.length
              ? () => visit(selection.history!.at(-1)!, selection.history!.slice(0, -1))
              : undefined
          }
          changed={refresh}
          close={() => select(undefined)}
          edit={edit}
          removed={() => {
            select(undefined);
            refresh();
          }}
        />
      )}
    </>
  );
}
