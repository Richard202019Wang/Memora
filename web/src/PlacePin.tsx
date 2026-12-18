import { useEffect, useState, type FormEvent } from 'react';
import { endpoint, photoTitle, text, write } from './client';
import type { Note } from './types';
import { Glyph, label } from './ReaderControls';
import { coordinates, formatPoint, type Pin } from './places';

export function PlacePin({ note }: { note: Note }) {
  const url = endpoint + '/' + note.id + '/place';
  const [pin, setPin] = useState<Pin | null>();
  const [error, fail] = useState(false);
  const [version, reload] = useState(0);
  const [editing, edit] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    fail(false);
    fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(10000)]),
    })
      .then(async (response) => {
        if (response.status === 401) location.reload();
        if (!response.ok) throw Error();
        const current = response.status === 204 ? null : await response.json();
        if (!request.signal.aborted) setPin(current);
      })
      .catch(() => {
        if (!request.signal.aborted) fail(true);
      });
    return () => request.abort();
  }, [url, version]);
  if (error)
    return (
      <button className="pin-toggle error" type="button" onClick={() => reload(version + 1)}>
        {label('Retry loading place', '重新加载地点')}
      </button>
    );
  if (pin === undefined) return null;
  return (
    <div className="note-place">
      <button
        type="button"
        className="pin-toggle"
        aria-expanded={editing}
        onClick={() => edit(!editing)}
      >
        <Glyph name="place" />
        {pin ? pin.label : label('Add to my map', '添加到私人地图')}
        {pin && <Glyph name="edit" />}
      </button>
      {editing && (
        <PinForm
          url={url}
          title={photoTitle(note)}
          pin={pin}
          cancel={() => edit(false)}
          saved={(value) => {
            setPin(value);
            edit(false);
            document.dispatchEvent(new Event('memora:places'));
          }}
        />
      )}
    </div>
  );
}

function PinForm({
  url,
  title,
  pin,
  cancel,
  saved,
}: {
  url: string;
  title: string;
  pin: Pin | null;
  cancel: () => void;
  saved: (value: Pin | null) => void;
}) {
  const [name, setName] = useState(pin?.label ?? title);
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
      const response = input ? await write(url, 'PUT', input) : await write(url, 'DELETE');
      if (!response.ok) throw Error();
      saved(input);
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
      <label>
        {label('Place name', '地点名称')}
        <input
          required
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={busy}
        />
      </label>
      <label>
        {label('Latitude, longitude', '纬度，经度')}
        <input
          value={point}
          required
          maxLength={100}
          autoComplete="off"
          placeholder="43.65, -79.38"
          onChange={(e) => change(e.target.value)}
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
          'Paste coordinates, then save to pin this note to your private map.',
          '粘贴坐标后点击保存，这条笔记就会标在你的私人地图上。',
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
