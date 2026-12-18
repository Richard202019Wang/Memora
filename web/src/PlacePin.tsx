import { useEffect, useRef, useState, type FormEvent } from 'react';
import { endpoint, photoTitle, text, write, read } from './client';
import type { Note } from './types';
import { Glyph, label } from './ReaderControls';
import {
  coordinates,
  formatPoint,
  isMapped,
  type Coordinates,
  type Pin,
  type Place,
  type SavedPlace,
  type Match,
  type Suggestion,
} from './places';
import { MapCanvas } from './MapCanvas';

export function PlacePin({ note }: { note: Note }) {
  const url = endpoint + '/' + note.id + '/place';
  const [pins, show] = useState<SavedPlace[]>();
  const [suggestions, suggest] = useState<Suggestion[]>([]);
  const [editing, edit] = useState<SavedPlace | Suggestion | 'new'>();
  const [error, fail] = useState(false);
  const [version, reload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
    fail(false);
    Promise.all([
      read<SavedPlace[]>('/api/v1/places?includeUnlocated=true&memoryId=' + note.id, signal),
      read<Suggestion[]>('/api/v1/places/suggestions?memoryId=' + note.id, signal),
    ])
      .then(([pins, proposals]) => {
        if (controller.signal.aborted) return;
        show(pins);
        suggest(proposals);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [note.id, version, note.organized]);
  function refresh() {
    edit(undefined);
    reload((n) => n + 1);
    document.dispatchEvent(new Event('memora:places'));
  }
  async function dismiss(item: Suggestion) {
    try {
      if (!(await write('/api/v1/places/suggestions/' + item.id, 'DELETE')).ok) throw Error();
      refresh();
    } catch {
      fail(true);
    }
  }
  if (error)
    return (
      <button type="button" className="pin-toggle error" onClick={refresh}>
        {label('Retry loading places', '重新加载地点')}
      </button>
    );
  if (!pins) return null;
  const draft = editing && editing !== 'new' ? editing : null;
  const pin = draft && !('matches' in draft) ? draft : null;
  const proposal = draft && 'matches' in draft ? draft : null;
  return (
    <div className="note-place">
      <div className="pin-buttons">
        {pins.map((p) => (
          <button key={p.id} type="button" className="pin-toggle" onClick={() => edit(p)}>
            <Glyph name="place" />
            {p.label}
            {!isMapped(p) && <small>{label('Not mapped', '待标记')}</small>}
            <Glyph name="edit" />
          </button>
        ))}
        <button type="button" className="pin-toggle" onClick={() => edit('new')}>
          <Glyph name="place" />
          {pins.length ? label('Add a place', '添加地点') : label('Add to my map', '添加到私人地图')}
        </button>
      </div>
      {!editing && !!suggestions.length && (
        <div className="place-proposals">
          <strong>{label('Places found in this note', '笔记中提到的地点')}</strong>
          <p>
            {label('Review a suggestion before adding it to your map.', '确认地点后才会添加到地图。')}
          </p>
          {suggestions.map((item) => (
            <div key={item.id}>
              <button type="button" onClick={() => edit(item)}>
                {item.label} ↗
              </button>
              <button type="button" onClick={() => dismiss(item)}>
                {label('Dismiss', '忽略')}
              </button>
            </div>
          ))}
        </div>
      )}
      {editing && (
        <PinForm
          key={pin ? 'pin' + pin.id : proposal ? 'idea' + proposal.id : 'new'}
          url={pin ? url + '/' + pin.id : url}
          pin={pin}
          proposal={proposal}
          title={photoTitle(note)}
          cancel={() => edit(undefined)}
          saved={refresh}
        />
      )}
    </div>
  );
}

function PinForm({
  url,
  title,
  pin,
  proposal,
  cancel,
  saved,
}: {
  url: string;
  title: string;
  pin: SavedPlace | null;
  proposal: Suggestion | null;
  cancel: () => void;
  saved: () => void;
}) {
  const [address, setAddress] = useState(pin?.address ?? proposal?.label ?? '');
  const [name, setName] = useState(pin?.label ?? proposal?.label ?? '');
  const customName = useRef(!!pin && pin.label !== pin.address);
  const [point, change] = useState(pin && isMapped(pin) ? formatPoint(pin) : '');
  const [city, setCity] = useState(false);
  const [picking, pick] = useState(false);
  const [busy, wait] = useState(false);
  const [locating, locate] = useState(false);
  const [issue, report] = useState<'location' | 'invalid' | 'failed'>();
  const [confirm, ask] = useState(false);
  const locked = busy || locating || confirm;
  const location = coordinates(point);
  function choose(position: Coordinates) {
    change(formatPoint(position));
    report(undefined);
    setCity(false);
    pick(false);
  }
  function currentPosition() {
    report(undefined);
    locate(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        choose(coords);
        locate(false);
      },
      () => {
        locate(false);
        report('location');
      },
      { timeout: 10000, maximumAge: 0 },
    );
  }
  async function save(input: Pin | null) {
    wait(true);
    report(undefined);
    try {
      const response = input
        ? await write(url, pin ? 'PUT' : 'POST', { ...input, suggestionId: proposal?.id })
        : await write(url, 'DELETE');
      if (!response.ok) throw Error();
      saved();
    } catch {
      report('failed');
    } finally {
      wait(false);
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (locked || picking) return;
    if (point.trim() && !location) return report('invalid');
    if (!address.trim() && !location) return;
    const fallback = address.trim() || title;
    void save({
      label: name.trim() || fallback.slice(0, 120),
      address: address.trim(),
      ...(location ?? { latitude: null, longitude: null }),
    });
  }
  return (
    <form className="pin-form" onSubmit={submit}>
      {proposal && <blockquote>{proposal.context}</blockquote>}
      <fieldset disabled={locked}>
        <AddressSearch
          value={address}
          initial={proposal?.matches}
          context={proposal?.context}
          update={(value) => {
            setAddress(value);
            if (!customName.current) setName(proposal?.label ?? '');
            change('');
            setCity(false);
            pick(false);
            report(undefined);
          }}
          select={(match) => {
            choose(match);
            setCity(match.city);
            setAddress(
              match.city
                ? [match.label, match.area].filter(Boolean).join(', ').slice(0, 240)
                : match.area || match.label,
            );
            if (!customName.current) setName(match.label);
          }}
        />
        <label>
          {label('Place name (optional)', '地点名称（可选）')}
          <input
            className="place-label"
            maxLength={120}
            value={name}
            placeholder={label('e.g. Our favorite café', '比如，常去的咖啡店')}
            onChange={(e) => {
              customName.current = !!e.target.value.trim();
              setName(e.target.value);
            }}
          />
        </label>
        <p className="pin-status" role="status">
          {location ? (
            <>
              <Glyph name="place" />
              {city
                ? label('City center · approximate', '城市中心 · 大致位置')
                : label('Location selected', '已选位置')}
            </>
          ) : (
            label(
              'Save the address now or choose a spot to include it in nearby searches.',
              '可以先保存地址，选定位置后即可在附近搜索中找到。',
            )
          )}
        </p>
        <div className="pin-options">
          {pin && isMapped(pin) && !point.trim() && (
            <button type="button" onClick={() => choose(pin)}>
              {label('Keep saved position', '沿用原位置')}
            </button>
          )}
          <button type="button" aria-expanded={picking} onClick={() => pick(!picking)}>
            {picking ? label('Close map', '收起地图') : label('Pick on map', '地图选点')}
          </button>
          {window.isSecureContext && navigator.geolocation && (
            <button type="button" onClick={currentPosition}>
              {locating ? text('loading') : label('Use my location', '使用当前位置')}
            </button>
          )}
        </div>
        {picking && <PointPicker start={location} choose={choose} />}
        <details className="pin-advanced">
          <summary>{label('Advanced options', '高级选项')}</summary>
          <label>
            {label('Latitude, longitude', '纬度，经度')}
            <input
              value={point}
              maxLength={100}
              autoComplete="off"
              placeholder="43.65, -79.38"
              onChange={(e) => {
                setCity(false);
                change(e.target.value);
                report(undefined);
              }}
            />
          </label>
        </details>
      </fieldset>
      {issue && (
        <p role="alert">
          {issue === 'failed'
            ? text('failure')
            : issue === 'location'
              ? label(
                  'Location unavailable. Pick a spot or save the address.',
                  '无法定位，可在地图上选点或先保存地址。',
                )
              : label(
                  'Check the coordinates or clear them to save just the address.',
                  '请核对经纬度，或清空后只保存地址。',
                )}
        </p>
      )}
      {confirm && <p>{label('Remove this place? Your note will stay.', '移除此地点？笔记将保留。')}</p>}
      <div className="time-actions">
        {pin && !confirm && (
          <button type="button" disabled={busy} onClick={() => ask(true)} className="unpin">
            {label('Remove place', '移除地点')}
          </button>
        )}
        <button type="button" disabled={busy} onClick={confirm ? () => ask(false) : cancel}>
          {text('cancel')}
        </button>
        {confirm ? (
          <button type="button" disabled={busy} onClick={() => save(null)} className="unpin">
            {label('Remove place', '移除地点')}
          </button>
        ) : (
          <button type="submit" disabled={locked || picking || (!point.trim() && !address.trim())}>
            {point.trim() ? label('Save place', '保存地点') : label('Save address', '保存地址')}
          </button>
        )}
      </div>
    </form>
  );
}

function AddressSearch({
  value,
  update,
  select,
  initial,
  context,
  jump = false,
}: {
  value: string;
  update: (text: string) => void;
  select: (m: Match) => void;
  initial?: Match[];
  context?: string;
  jump?: boolean;
}) {
  const [matches, show] = useState(initial);
  const [searching, wait] = useState(false);
  const [error, fail] = useState(false);
  const request = useRef(0);
  function clear() {
    request.current++;
    wait(false);
    show(undefined);
    fail(false);
  }
  async function lookup() {
    if (!value.trim() || searching) return;
    clear();
    const ticket = request.current;
    wait(true);
    try {
      const response = await write('/api/v1/places/lookup', 'POST', { label: value.trim(), context });
      if (!response.ok) throw Error();
      const results: Match[] = await response.json();
      if (ticket === request.current) show(results);
    } catch {
      if (ticket === request.current) fail(true);
    } finally {
      if (ticket === request.current) wait(false);
    }
  }
  return (
    <div className="address-search">
      <label>
        {jump ? label('Move map to', '移动地图到') : label('Address or place', '地址或地点')}
        <input
          value={value}
          maxLength={240}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          placeholder={
            jump
              ? label('City or landmark', '城市或地标')
              : label('Street address, café or city', '输入街道地址、店名或城市')
          }
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void lookup();
            }
          }}
          onChange={(e) => {
            clear();
            update(e.target.value);
          }}
        />
      </label>
      <button
        className="local-lookup"
        type="button"
        onClick={lookup}
        disabled={searching || !value.trim()}
      >
        {searching ? text('loading') : label('Find locally', '本地查找')}
      </button>
      {error && <p role="alert">{text('failure')}</p>}
      {matches &&
        (matches.length ? (
          <div className="local-results">
            {matches.map((m, i) => (
              <button
                type="button"
                key={i}
                onClick={() => {
                  clear();
                  select(m);
                }}
              >
                <strong>{m.label}</strong>
                <small>
                  {[
                    m.area,
                    m.saved
                      ? label('Saved on my map', '我的地图')
                      : m.city
                        ? label('City center · approximate', '城市中心 · 大致位置')
                        : label('Local map', '本地地图'),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </button>
            ))}
          </div>
        ) : (
          <p role="status">
            {jump
              ? label('Try another city name.', '试试其他城市名。')
              : label(
                  'No local match. Street search needs an offline area with address data.',
                  '本地未找到匹配。街道查询需要包含地址的离线地图包。',
                )}
          </p>
        ))}
    </div>
  );
}

const emptyPins: Place[] = [];
const ignore = () => {};
function PointPicker({ start, choose }: { start?: Coordinates; choose: (p: Coordinates) => void }) {
  const [query, search] = useState('');
  const [target, move] = useState(start);
  return (
    <div className="point-picker">
      <AddressSearch
        jump
        value={query}
        update={search}
        select={(m) => {
          search(m.label);
          move(m);
        }}
      />
      <p>
        {label(
          'Tap or drag to center the marker on your spot.',
          '轻点或拖动地图，将标记对准目标位置。',
        )}
      </p>
      <MapCanvas pins={emptyPins} onSelect={ignore} onCenter={ignore} picker={{ target, choose }} />
    </div>
  );
}
