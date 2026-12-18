import { useEffect, useState, type FormEvent } from 'react';
import { endpoint, photoTitle, text, write, read } from './client';
import type { Note } from './types';
import { Glyph, label } from './ReaderControls';
import { coordinates, formatPoint, type Pin, type Place, type Match, type Suggestion } from './places';

export function PlacePin({ note }: { note: Note }) {
  const url = endpoint + '/' + note.id + '/place';
  const [pins, show] = useState<Place[]>();
  const [suggestions, suggest] = useState<Suggestion[]>([]);
  const [editing, edit] = useState<Place | Suggestion | 'new'>();
  const [error, fail] = useState(false);
  const [version, reload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
    fail(false);
    Promise.all([
      read<Place[]>('/api/v1/places?memoryId=' + note.id, signal),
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
  const pin = draft && 'latitude' in draft ? draft : null;
  const proposal = draft && 'matches' in draft ? draft : null;
  return (
    <div className="note-place">
      <div className="pin-buttons">
        {pins.map((p) => (
          <button key={p.id} type="button" className="pin-toggle" onClick={() => edit(p)}>
            <Glyph name="place" />
            {p.label}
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
  pin: Place | null;
  proposal: Suggestion | null;
  cancel: () => void;
  saved: () => void;
}) {
  const [matches, setMatches] = useState<Match[] | undefined>(proposal?.matches);
  const [selected, select] = useState<Match>();
  async function lookup() {
    wait(true);
    report(undefined);
    try {
      const response = await write('/api/v1/places/lookup', 'POST', {
        label: name,
        context: proposal?.context,
      });
      if (!response.ok) throw Error();
      setMatches(await response.json());
    } catch {
      report('failed');
    } finally {
      wait(false);
    }
  }
  const [name, setName] = useState(pin?.label ?? proposal?.label ?? title);
  const [point, change] = useState(pin ? formatPoint(pin) : '');
  const [busy, wait] = useState(false);
  const [locating, locate] = useState(false);
  const [issue, report] = useState<'location' | 'invalid' | 'failed'>();
  const [confirm, ask] = useState(false);
  function currentPosition() {
    report(undefined);
    locate(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        select(undefined);
        change(formatPoint(coords));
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
    const location = coordinates(point);
    if (!name.trim() || !location) return report('invalid');
    if (!busy && !locating && !confirm) void save({ ...location, label: name.trim() });
  }
  return (
    <form className="pin-form" onSubmit={submit}>
      {proposal && <blockquote>{proposal.context}</blockquote>}
      <label>
        {label('Place name', '地点名称')}
        <input
          required
          maxLength={120}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setMatches(undefined);
            if (selected) {
              change('');
              select(undefined);
            }
          }}
          disabled={busy}
        />
      </label>
      <button
        className="locate"
        type="button"
        onClick={lookup}
        disabled={busy || locating || !name.trim()}
      >
        {label('Look up on this Mac', '在本机查找地点')}
      </button>
      {matches &&
        (matches.length ? (
          <div className="local-results">
            {matches.map((m, i) => (
              <button
                type="button"
                key={i}
                disabled={busy || locating}
                aria-pressed={selected === m}
                onClick={() => {
                  select(m);
                  change(formatPoint(m));
                  report(undefined);
                }}
              >
                <strong>{m.label}</strong>
                <small>
                  {m.area} ·{' '}
                  {m.city ? label('City center', '城市中心') : label('Local map', '本地地图')}
                </small>
              </button>
            ))}
          </div>
        ) : (
          <p>
            {label(
              'No local match. Try a city, load a regional map, or paste coordinates.',
              '未找到本地匹配。可输入城市名、加载区域地图或粘贴坐标。',
            )}
          </p>
        ))}
      <label>
        {label('Latitude, longitude', '纬度，经度')}
        <input
          value={point}
          required
          maxLength={100}
          autoComplete="off"
          placeholder="43.65, -79.38"
          onChange={(e) => {
            select(undefined);
            change(e.target.value);
          }}
          disabled={busy || locating}
        />
      </label>
      {window.isSecureContext && navigator.geolocation && (
        <button type="button" className="locate" disabled={busy || locating} onClick={currentPosition}>
          {locating ? text('loading') : label('Use my location', '使用当前位置')}
        </button>
      )}
      <p>
        {label(
          'Check the coordinates before saving. A city center is an approximate location.',
          '保存前请核对坐标，城市中心只表示大致位置。',
        )}
      </p>
      {issue && (
        <p role="alert">
          {issue === 'failed'
            ? text('failure')
            : issue === 'location'
              ? label(
                  'Location unavailable. Enter coordinates manually.',
                  '无法获取当前位置，请手动输入坐标。',
                )
              : label(
                  'Enter a name and valid latitude (−90 to 90) and longitude (−180 to 180).',
                  '请填写地点名称，纬度须在 ±90 内，经度须在 ±180 内。',
                )}
        </p>
      )}
      {confirm && (
        <p>
          {label(
            'Remove this pin? The note will stay on your board.',
            '要移除此标记吗？笔记会保留在灵感板。',
          )}
        </p>
      )}
      <div className="time-actions">
        {pin && !confirm && (
          <button type="button" disabled={busy} onClick={() => ask(true)} className="unpin">
            {label('Remove pin', '移除标记')}
          </button>
        )}
        <button type="button" disabled={busy} onClick={confirm ? () => ask(false) : cancel}>
          {text('cancel')}
        </button>
        {confirm ? (
          <button type="button" disabled={busy} onClick={() => save(null)} className="unpin">
            {label('Remove pin', '移除标记')}
          </button>
        ) : (
          <button type="submit" disabled={busy || locating}>
            {label('Save place', '保存地点')}
          </button>
        )}
      </div>
    </form>
  );
}
