import { useEffect, useRef, useState } from 'react';
import { language, read, text } from './client';
import { Glyph, label } from './ReaderControls';
import { sourceName } from './connectors';
import { formatPoint, position, project, viewport, world, type Place, type View } from './places';

export function Places({ open, revision }: { open: (id: number) => Promise<void>; revision: number }) {
  const [places, setPlaces] = useState<Place[]>();
  const [reload, update] = useState(0);
  const [error, fail] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => update((n) => n + 1);
    fail(false);
    read<Place[]>('/api/v1/places', AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
      .then((data) => {
        if (!controller.signal.aborted) setPlaces(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    document.addEventListener('memora:places', refresh);
    return () => {
      controller.abort();
      document.removeEventListener('memora:places', refresh);
    };
  }, [reload, revision]);
  return (
    <section id="places-page">
      <a href="#notes" className="back-notes">
        ← {text('heading')}
      </a>
      <h1 tabIndex={-1} autoFocus>
        {label('My map', '私人地图')}
      </h1>
      <p className="subtitle">
        {label(
          'Only places you pin appear here. The map loads from Memora, with no external map requests.',
          '这里仅显示你亲自标记的地点。地图由 Memora 本地加载，无需请求外部地图服务。',
        )}
      </p>
      {error && (
        <p role="alert">
          {text('offline')}{' '}
          <button type="button" onClick={() => update((n) => n + 1)}>
            {text('refresh')}
          </button>
        </p>
      )}
      {places ? <Atlas places={places} open={open} /> : !error && <p role="status">{text('loading')}</p>}
    </section>
  );
}

function Atlas({ places, open }: { places: Place[]; open: (id: number) => Promise<void> }) {
  const [view, setView] = useState(world);
  const [selected, choose] = useState<number>();
  const [query, search] = useState('');
  const [missing, warn] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; start: View } | null>(null);
  const matches = places.filter((p) =>
    [p.label, p.title, p.provider && sourceName(p.provider, language)].some((value) =>
      value?.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  const active = matches.find((p) => p.memoryId === selected);
  function select(p: Place, center = false) {
    choose(p.memoryId);
    warn(false);
    if (center) {
      const { x, y } = project(p);
      setView(viewport(x, y, Math.max(view.zoom, 4)));
      frame.current?.scrollIntoView({ block: 'nearest' });
    }
  }
  function zoom(by: number) {
    const center = active ? project(active) : view;
    setView(viewport(center.x, center.y, view.zoom * by));
  }
  async function visit(p: Place) {
    warn(false);
    try {
      await open(p.memoryId);
    } catch {
      warn(true);
    }
  }
  const style = {
    width: view.zoom * 100 + '%',
    height: view.zoom * 100 + '%',
    left: (0.5 - view.x * view.zoom) * 100 + '%',
    top: (0.5 - view.y * view.zoom) * 100 + '%',
  };
  return (
    <div className="atlas">
      <div className="atlas-main">
        <div
          className="world-frame"
          tabIndex={0}
          ref={frame}
          role="group"
          aria-label={label(
            'Map. Zoom in, then drag or use the arrow keys to pan.',
            '地图。放大后可拖动或按方向键平移。',
          )}
          onPointerDown={(e) => {
            if (e.button !== 0 || !e.isPrimary || (e.target as HTMLElement).closest('button')) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, start: view };
          }}
          onPointerMove={(e) => {
            const p = drag.current;
            if (!p || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const { width, height } = e.currentTarget.getBoundingClientRect();
            setView(
              viewport(
                p.start.x + (p.x - e.clientX) / width / p.start.zoom,
                p.start.y + (p.y - e.clientY) / height / p.start.zoom,
                p.start.zoom,
              ),
            );
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
          onKeyDown={(e) => {
            const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
            const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
            if (!dx && !dy) return;
            e.preventDefault();
            setView(
              viewport(view.x + (dx * 0.15) / view.zoom, view.y + (dy * 0.15) / view.zoom, view.zoom),
            );
          }}
        >
          <div className="land" style={style} />
          {matches.map((p) => {
            const { left, top } = position(p, view);
            if (left < 0 || top < 0 || left > 1 || top > 1) return null;
            return (
              <button
                type="button"
                className="map-marker"
                key={p.memoryId}
                style={{
                  left: `clamp(14px, ${left * 100}%, 100% - 14px)`,
                  top: `clamp(14px, ${top * 100}%, 100% - 14px)`,
                }}
                aria-pressed={selected === p.memoryId}
                aria-label={p.label}
                title={p.label}
                onClick={() => select(p)}
              >
                <Glyph name="place" />
              </button>
            );
          })}
        </div>
        <div className="map-tools">
          <button
            type="button"
            aria-label={label('Zoom out', '缩小')}
            disabled={view.zoom === 1}
            onClick={() => zoom(0.5)}
          >
            −
          </button>
          <span>{view.zoom}×</span>
          <button
            type="button"
            aria-label={label('Zoom in', '放大')}
            disabled={view.zoom >= 128}
            onClick={() => zoom(2)}
          >
            +
          </button>
          <button
            type="button"
            onClick={() => {
              setView(world);
              choose(undefined);
            }}
          >
            {label('Show world', '显示全球')}
          </button>
        </div>
        {active ? (
          <button type="button" className="place-open" onClick={() => visit(active)}>
            <span>
              <strong>{active.label}</strong>
              <small>{active.title}</small>
            </span>
            <b>{label('Open note', '打开笔记')} ↗</b>
          </button>
        ) : (
          <p className="map-instructions">
            {places.length
              ? label(
                  'Select a pin or a place. Zoom in and drag to explore.',
                  '选择标记或地点，放大后可拖动地图。',
                )
              : label(
                  'Open a note and choose “Add to my map” to save a place.',
                  '打开一篇笔记，点击“添加到私人地图”即可保存地点。',
                )}
          </p>
        )}
        {missing && <p role="alert">{text('sourceMissing')}</p>}
        <p className="map-credit">{label('Overview map · Natural Earth', '概览地图 · Natural Earth')}</p>
      </div>
      <section className="place-list">
        <h2>
          {label('Saved places', '标记地点')} <span>{places.length.toLocaleString(language)}</span>
        </h2>
        {!!places.length && (
          <input
            type="search"
            value={query}
            maxLength={120}
            onChange={(e) => search(e.target.value)}
            aria-label={label('Search places', '搜索地点')}
            placeholder={label('Find a place or note', '查找地点或笔记')}
          />
        )}
        <ul>
          {matches.map((p) => (
            <li key={p.memoryId} data-selected={selected === p.memoryId}>
              <button
                type="button"
                className="place-select"
                aria-pressed={selected === p.memoryId}
                onClick={() => select(p, true)}
              >
                <Glyph name="place" />
                <span>
                  <strong>{p.label}</strong>
                  <small>
                    {p.provider && sourceName(p.provider, language) + ' · '}
                    {formatPoint(p)}
                  </small>
                </span>
              </button>
              <button
                type="button"
                className="place-shortcut"
                aria-label={label('Open note', '打开笔记') + ' · ' + p.title}
                onClick={() => visit(p)}
              >
                ↗
              </button>
            </li>
          ))}
        </ul>
        {!matches.length && (
          <p>{places.length ? text('noMatches') : label('No places yet.', '暂未标记地点。')}</p>
        )}
      </section>
    </div>
  );
}
