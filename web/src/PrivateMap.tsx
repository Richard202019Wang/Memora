import { useEffect, useRef, useState } from 'react';
import { language, read, text, write } from './client';
import { Glyph, label } from './ReaderControls';
import { sourceName } from './connectors';
import {
  isMapped,
  type SavedPlace,
  type Area,
  type Coordinates,
  type Place,
  type Suggestion,
} from './places';
import { AddressSearch } from './AddressSearch';
import { MapCanvas } from './MapCanvas';
import type { Finding } from './assistant/model';

export function Places({ open, revision }: { open: (id: number) => Promise<void>; revision: number }) {
  const [places, setPlaces] = useState<SavedPlace[]>();
  const [suggestions, propose] = useState<Suggestion[]>([]);
  const [reload, refresh] = useState(0);
  const [error, fail] = useState(false);
  const [area, scope] = useState<Area>();
  const [radius, range] = useState(5);
  const [center, move] = useState<Coordinates>();
  const [locating, busy] = useState(false);
  const [locationError, unavailable] = useState(false);
  const [query, search] = useState('');
  const [finding, find] = useState(false);
  const [destination, typeDestination] = useState('');
  const [centerLabel, setCenterLabel] = useState('');
  const [focus, select] = useState<{ place: Place; center: boolean }>();
  const [loading, wait] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    const listener = () => refresh((n) => n + 1);
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    fail(false);
    wait(true);
    const list = async (): Promise<SavedPlace[]> => {
      if (!area) return read<SavedPlace[]>('/api/v1/places?includeUnlocated=true', signal);
      const response = await write('/api/v1/places/nearby', 'POST', area);
      if (!response.ok) throw Error();
      return response.json();
    };
    Promise.all([list(), read<Suggestion[]>('/api/v1/places/suggestions', signal)])
      .then(([items, next]) => {
        if (!controller.signal.aborted) {
          setPlaces(items);
          propose(next);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          fail(true);
          setPlaces([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) wait(false);
      });
    const timer = window.setInterval(() => {
      if (!document.hidden)
        read<Suggestion[]>('/api/v1/places/suggestions', controller.signal)
          .then((items) => {
            if (!controller.signal.aborted) propose(items);
          })
          .catch(() => {});
    }, 30000);
    document.addEventListener('memora:places', listener);
    return () => {
      clearInterval(timer);
      controller.abort();
      document.removeEventListener('memora:places', listener);
    };
  }, [area, reload, revision]);
  function nearby(p?: Coordinates, km = radius, name = '') {
    setCenterLabel(name);
    find(false);
    scope(p ? { latitude: p.latitude, longitude: p.longitude, radiusKm: km } : undefined);
    search('');
    select(undefined);
    unavailable(false);
    setPlaces([]);
  }
  function here() {
    unavailable(false);
    busy(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        busy(false);
        nearby(coords);
      },
      () => {
        busy(false);
        unavailable(true);
      },
      { timeout: 10000, maximumAge: 0 },
    );
  }
  const matches = (places ?? []).filter((p) =>
    [p.label, p.address, p.title, p.provider && sourceName(p.provider, language)].some((value) =>
      value?.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  const mapped = matches.filter(isMapped);
  const waiting = matches.filter((p) => !isMapped(p));
  const current = mapped.find((p) => p.id === focus?.place.id);
  async function visit(id: number) {
    try {
      await open(id);
    } catch {
      fail(true);
    }
  }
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
          'Explore places you confirmed, across notes and collections.',
          '查看自己在笔记和收藏中确认过的地点。',
        )}
      </p>
      <div className="near-tools">
        <label>
          {label('Within', '范围')}
          <select
            value={radius}
            disabled={locating}
            onChange={(e) => {
              const n = Number(e.target.value);
              range(n);
              if (area) nearby(area, n, centerLabel);
            }}
          >
            {[1, 2, 5, 10, 25, 50, 100].map((k) => (
              <option key={k} value={k}>
                {k} km
              </option>
            ))}
          </select>
        </label>
        <button type="button" disabled={locating || !center} onClick={() => nearby(center)}>
          {label('Search this area', '搜索当前区域')}
        </button>
        <button
          type="button"
          className="find-destination"
          aria-expanded={finding}
          disabled={locating}
          onClick={() => find(!finding)}
        >
          {label('Find by address', '搜店名或地址')}
        </button>
        {window.isSecureContext && navigator.geolocation && (
          <button type="button" disabled={locating} onClick={here}>
            {locating ? text('loading') : label('Near me', '我的附近')}
          </button>
        )}
        {area && (
          <button type="button" disabled={locating} onClick={() => nearby()}>
            {label('Clear radius', '清除范围')} ×
          </button>
        )}
      </div>
      {finding && (
        <div className="map-destination">
          <AddressSearch
            value={destination}
            update={typeDestination}
            select={(m) => {
              const title = [m.label, m.area && m.area !== m.label && m.area]
                .filter(Boolean)
                .join(' · ');
              typeDestination(m.label);
              nearby(
                m,
                radius,
                m.approximate || m.city ? title + label(' (approximate)', '（大致位置）') : title,
              );
              frame.current?.scrollIntoView({ block: 'nearest' });
            }}
          />
          <p>
            {label(
              'Select a result to see your saved places nearby.',
              '选中结果后，地图会显示它附近的收藏和笔记。',
            )}
          </p>
        </div>
      )}
      {centerLabel && (
        <p className="search-origin">
          <Glyph name="place" />
          {centerLabel}
        </p>
      )}
      {locationError && (
        <p role="alert">
          {label(
            'Location unavailable. Move the map and search this area.',
            '定位不可用，请移动地图后搜索当前区域。',
          )}
        </p>
      )}
      {error && (
        <p role="alert">
          {text('offline')}{' '}
          <button type="button" onClick={() => refresh((n) => n + 1)}>
            {text('refresh')}
          </button>
        </p>
      )}
      {places ? (
        <div className="atlas">
          <div ref={frame} className="atlas-main">
            <MapCanvas
              pins={mapped}
              focus={focus}
              onCenter={move}
              near={area}
              onSelect={(place) => select({ place, center: false })}
            />
            {current ? (
              <button className="place-open" type="button" onClick={() => visit(current.memoryId)}>
                <span>
                  <strong>{current.label}</strong>
                  {current.address && current.address !== current.label && (
                    <small>{current.address}</small>
                  )}
                  <small>{current.title}</small>
                </span>
                <b>{label('Open note', '打开笔记')} ↗</b>
              </button>
            ) : (
              <p className="map-instructions">
                {area
                  ? label(
                      'Distances are measured from the blue point in a straight line.',
                      '距离为到蓝色标记点的直线距离。',
                    )
                  : places.some(isMapped)
                    ? label(
                        'Choose a place to explore its note. Drag the map to move.',
                        '选择地点可打开笔记。拖动地图可以平移。',
                      )
                    : places.length
                      ? label(
                          'Choose a saved address to mark it on the map.',
                          '选择已保存的地址，为它标记位置。',
                        )
                      : label(
                          'Open a note and choose “Add to my map” to save your first place.',
                          '打开笔记，点击“添加到私人地图”保存第一个地点。',
                        )}
              </p>
            )}
            {area && !!places.length && !loading && (
              <AskNearby key={JSON.stringify([area, reload, revision])} area={area} open={visit} />
            )}
          </div>
          <div className="place-stack">
            <section className="place-list">
              <h2>
                {area ? label('Nearby places', '附近的地点') : label('Saved places', '标记地点')}
                <span>{matches.length.toLocaleString(language)}</span>
              </h2>
              {!!places.length && (
                <input
                  type="search"
                  value={query}
                  maxLength={240}
                  onChange={(e) => search(e.target.value)}
                  aria-label={label('Search places', '搜索地点')}
                  placeholder={label('Place, address or note', '地点、地址或笔记')}
                />
              )}
              <ul>
                {mapped.map((p) => (
                  <li key={p.id} data-selected={current?.id === p.id}>
                    <button
                      type="button"
                      className="place-select"
                      aria-pressed={current?.id === p.id}
                      onClick={() => {
                        select({ place: p, center: true });
                        frame.current?.scrollIntoView({ block: 'nearest' });
                      }}
                    >
                      <Glyph name="place" />
                      <span>
                        <strong>{p.label}</strong>
                        <small>
                          {[
                            p.meters != null && (p.meters / 1000).toFixed(2) + ' km',
                            p.address && p.address !== p.label ? p.address : p.title,
                            p.provider && sourceName(p.provider, language),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="place-shortcut"
                      aria-label={label('Open note', '打开笔记') + ' · ' + p.title}
                      onClick={() => visit(p.memoryId)}
                    >
                      ↗
                    </button>
                  </li>
                ))}
              </ul>
              {!!waiting.length && (
                <div className="waiting-places">
                  <h3>{label('Not on the map yet', '待标记地址')}</h3>
                  <ul>
                    {waiting.map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          className="place-select"
                          onClick={() => visit(p.memoryId)}
                        >
                          <span>
                            <strong>{p.label}</strong>
                            <small>{p.address === p.label ? p.title : p.address}</small>
                          </span>
                          <Glyph name="edit" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {!matches.length && (
                <p>
                  {loading
                    ? text('loading')
                    : places.length
                      ? text('noMatches')
                      : area
                        ? label('No pins in this radius.', '此范围内还没有标记。')
                        : label('No places yet.', '暂未标记地点。')}
                </p>
              )}
            </section>
            {!!suggestions.length && (
              <section className="place-list pending-places">
                <h2>{label('Review places', '待确认地点')}</h2>
                <p>
                  {label(
                    'AI found these names. Open the note to check the location.',
                    'AI 在原文中找到了这些名字。打开笔记确认位置。',
                  )}
                </p>
                <ul>
                  {suggestions.map((s) => (
                    <li key={s.id}>
                      <button className="place-select" type="button" onClick={() => visit(s.memoryId)}>
                        <span>
                          <strong>{s.label}</strong>
                          <small>{s.title}</small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      ) : (
        !error && <p role="status">{text('loading')}</p>
      )}
    </section>
  );
}

function AskNearby({ area, open }: { area: Area; open: (id: number) => void }) {
  const [pending, wait] = useState(false);
  const [message, status] = useState('');
  const [results, show] = useState<Finding[]>([]);
  async function ask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = String(new FormData(event.currentTarget).get('question') ?? '').trim();
    if (!question || pending) return;
    wait(true);
    status('');
    show([]);
    try {
      const response = await write(
        '/api/v1/places/ask',
        'POST',
        { area, input: { question, language } },
        90000,
      );
      if (!response.ok) throw Error();
      const data = await response.json();
      show(data.findings);
      if (!data.findings.length)
        status(
          data.status === 'indexing'
            ? label('Preparing notes. Try again shortly.', '笔记正在建立索引，请稍后再试。')
            : label('No supporting note in this radius.', '此范围内没有找到支持答案的笔记。'),
        );
    } catch {
      status(
        label(
          'Local AI unavailable. Your place list is still available.',
          '本地 AI 暂时不可用，仍可查看地点列表。',
        ),
      );
    } finally {
      wait(false);
    }
  }
  return (
    <section className="ask-nearby">
      <h3>
        {label('Ask about notes within ', '询问范围内的笔记 · ')}
        {area.radiusKm} km
      </h3>
      <form onSubmit={ask}>
        <input
          required
          maxLength={500}
          name="question"
          aria-label={label('Nearby question', '附近问答')}
          placeholder={label('What did I save nearby?', '附近有哪些我收藏过的地方？')}
        />
        <button type="submit" disabled={pending}>
          {pending ? text('loading') : label('Ask', '提问')}
        </button>
      </form>
      {message && <p role="status">{message}</p>}
      {results.map((f, i) => (
        <button className="place-open" type="button" key={i} onClick={() => open(f.source.id)}>
          <span>
            <strong>{f.text}</strong>
            <small>
              {f.source.title} · {f.source.quote}
            </small>
          </span>
          ↗
        </button>
      ))}
    </section>
  );
}
