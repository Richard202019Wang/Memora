import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import { language, photoTitle, read, write, endpoint } from './client';
import type { Note } from './types';
import {
  labels,
  purposes,
  purposeName,
  localInput,
  tomorrow,
  toInstant,
  type Reminder,
  type Related,
} from './organization';
import { useDialog } from './hooks';
import { PlacePin } from './PlacePin';

const glyphs = {
  type: 'M3 4h8l10 10-7 7L3 10z M8 8h.1',
  bell: 'M5 11a7 7 0 0 1 14 0c0 3 1 4 2 6H3c1-2 2-3 2-6M10 20q2 2 4 0M12 2v2',
  link: 'M9 15l6-6m-5-2 2-2a5 5 0 0 1 7 7l-2 2M7 10l-2 2a5 5 0 0 0 7 7l2-2',
  open: 'M5 12h14m-6-6 6 6-6 6',
  back: 'M19 12H5m6-6-6 6 6 6',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6 6 18',
  edit: 'M15 5l4 4m-16 12 5-1L21 7l-4-4L4 16z',
  check: 'M4 12l5 5L20 6',
  down: 'M6 9l6 6 6-6',
};
export function Icon({ name }: { name: keyof typeof glyphs }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="icon"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.75"
    >
      <path d={glyphs[name]} />
    </svg>
  );
}
const updateReminders = () => document.dispatchEvent(new Event('memora:agenda'));
export function useCustomTypes(revision: number) {
  const [custom, set] = useState<string[]>([]);
  useEffect(() => {
    const abort = new AbortController();
    read<string[]>('/api/v1/purposes', AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]))
      .then((v) => {
        if (Array.isArray(v) && !abort.signal.aborted) set(v);
      })
      .catch(() => {});
    return () => abort.abort();
  }, [revision]);
  return custom;
}
type Open = (id: number) => Promise<void>;
export function TypeFilter({
  value,
  custom,
  change,
}: {
  value: string;
  custom: string[];
  change: (next: string) => void;
}) {
  const t = labels[language];
  return (
    <label className="type-filter" data-selected={!!value}>
      <Icon name="type" />
      <span>{value ? purposeName(value, language) : t.filter}</span>
      <Icon name="down" />
      <select value={value} aria-label={t.type} onChange={(e) => change(e.target.value)}>
        <option value="">{t.filter}</option>
        {[...new Set([...purposes, ...custom, ...(value ? [value] : [])])].map((p) => (
          <option key={p} value={p}>
            {purposeName(p, language)}
          </option>
        ))}
      </select>
    </label>
  );
}

function PurposePicker({
  note,
  custom,
  changed,
}: {
  note: Note;
  custom: string[];
  changed: () => void;
}) {
  const t = labels[language];
  const [editing, edit] = useState(false),
    [name, set] = useState(''),
    [error, fail] = useState(''),
    [busy, wait] = useState(false);
  const value = note.purpose || 'other';
  async function save(next: string) {
    if (busy) return;
    wait(true);
    fail('');
    try {
      const response = await write(endpoint + '/' + note.id + '/purpose', 'PUT', {
        value: next,
        version: note.purposeRevision,
        revision: note.revision,
      });
      if (!response.ok)
        return fail(
          response.status === 409 ? t.stale : response.status === 400 ? t.invalidType : t.error,
        );
      edit(false);
      set('');
      changed();
    } catch {
      fail(t.error);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="purpose">
      <div className="purpose-label">
        <button
          type="button"
          aria-label={t.editType + ' · ' + purposeName(value, language)}
          aria-expanded={editing}
          onClick={() => {
            edit(!editing);
            fail('');
          }}
        >
          <Icon name="type" />
          {purposeName(value, language)}
          <Icon name="down" />
        </button>
        {!note.confirmedPurpose &&
          !editing &&
          (!note.organized ? (
            <small>{t.picking}</small>
          ) : (
            value !== 'other' && (
              <>
                <small>{t.suggest}</small>
                <button
                  className="confirm-purpose"
                  type="button"
                  disabled={busy}
                  onClick={() => save(value)}
                >
                  <Icon name="check" />
                  {t.confirm}
                </button>
              </>
            )
          ))}
      </div>
      {editing && (
        <div className="type-editor">
          <p>{t.learn}</p>
          <div className="type-options">
            {[...new Set([...purposes, ...custom, value])].map((key) => (
              <button
                type="button"
                key={key}
                aria-pressed={note.confirmedPurpose && value === key}
                disabled={busy}
                onClick={() => save(key)}
              >
                {purposeName(key, language)}
              </button>
            ))}
            {note.confirmedPurpose && (
              <button type="button" disabled={busy} onClick={() => save('auto')}>
                {t.auto}
              </button>
            )}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) void save('custom:' + name.trim());
            }}
          >
            <input
              value={name}
              aria-label={t.newType}
              placeholder={t.newType}
              maxLength={32}
              onChange={(e) => set(e.target.value)}
            />
            <button type="submit" disabled={busy || !name.trim()}>
              {t.use}
            </button>
          </form>
        </div>
      )}
      <p role="alert">{error}</p>
    </div>
  );
}

function useReminders(note?: Note, includeOff = false) {
  const [items, set] = useState<Reminder[]>([]),
    [failed, fail] = useState(false),
    [tick, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    let timer: number;
    const reload = () => refresh((v) => v + 1);
    async function fetchItems() {
      try {
        const data = await read<Reminder[]>(
          '/api/v1/reminders' +
            (note ? '?memoryId=' + note.id : includeOff ? '?includeOff=true' : ''),
          AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        );
        if (!active) return;
        if (!Array.isArray(data)) throw new Error();
        set(data);
        fail(false);
      } catch {
        if (active) fail(true);
      }
      if (active) timer = window.setTimeout(fetchItems, 30000);
    }
    void fetchItems();
    document.addEventListener('memora:agenda', reload);
    window.addEventListener('focus', reload);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
      document.removeEventListener('memora:agenda', reload);
      window.removeEventListener('focus', reload);
    };
  }, [note?.id, note?.revision, note?.organized, includeOff, tick]);
  return { items, failed };
}
function dateLabel(at: string) {
  return new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(at),
  );
}
function TimeForm({
  initial,
  busy,
  save,
  close,
}: {
  initial?: string;
  busy: boolean;
  save: (value: string) => void;
  close: () => void;
}) {
  const t = labels[language];
  const [value, set] = useState(() => (initial ? localInput(new Date(initial)) : tomorrow())),
    [invalid, flag] = useState(false);
  return (
    <form
      className="time-form"
      onSubmit={(e) => {
        e.preventDefault();
        const utc = toInstant(value);
        if (!utc) return flag(true);
        flag(false);
        save(utc);
      }}
    >
      <label>
        {t.pickTime}
        <small>{Intl.DateTimeFormat().resolvedOptions().timeZone}</small>
        <input
          type="datetime-local"
          required
          value={value}
          onChange={(e) => {
            flag(false);
            set(e.target.value);
          }}
        />
      </label>
      <div className="time-options">
        <button
          type="button"
          onClick={() => {
            set(localInput(new Date(Date.now() + 3600000)));
            flag(false);
          }}
        >
          {t.snooze}
        </button>
        <button
          type="button"
          onClick={() => {
            set(tomorrow());
            flag(false);
          }}
        >
          {t.tomorrow}
        </button>
      </div>
      {invalid && <p role="alert">{t.invalid}</p>}
      <div className="time-actions">
        <button type="button" disabled={busy} onClick={close}>
          {t.cancel}
        </button>
        <button disabled={busy} type="submit">
          {t.save}
        </button>
      </div>
    </form>
  );
}

function ReminderRows({ items, note, open }: { items: Reminder[]; note?: Note; open?: Open }) {
  const t = labels[language];
  const [editing, edit] = useState<number>(),
    [busy, wait] = useState(false),
    [error, fail] = useState('');
  async function change(r?: Reminder, dueAt?: string, remove = false) {
    if (busy) return;
    wait(true);
    fail('');
    try {
      const response = r
        ? await write(
            '/api/v1/reminders/' + r.id + (remove ? '?revision=' + r.revision : ''),
            remove ? 'DELETE' : 'PUT',
            remove
              ? undefined
              : { enabled: dueAt ? r.enabled : !r.enabled, revision: r.revision, dueAt },
          )
        : await write(endpoint + '/' + note!.id + '/reminders', 'POST', { dueAt });
      if (!response.ok) {
        if (response.status === 409) {
          updateReminders();
          edit(undefined);
        }
        return fail(
          response.status === 409 ? t.stale : response.status === 400 ? t.invalid : t.error,
        );
      }
      edit(undefined);
      updateReminders();
    } catch {
      fail(t.error);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {items.map((r) => {
        const at = new Date(r.dueAt);
        const title = photoTitle(r);
        return (
          <div className="reminder-entry" key={r.id}>
            <div className="reminder-row" data-off={!r.enabled}>
              <div className="day-print" aria-hidden="true">
                <span>{at.toLocaleDateString(language, { month: 'short' })}</span>
                {at.getDate()}
              </div>
              <div className="reminder-copy">
                {open && (
                  <button
                    type="button"
                    className="reminder-title"
                    onClick={() => void open(r.memoryId)}
                  >
                    {title}
                  </button>
                )}
                <button
                  type="button"
                  className="reminder-time"
                  disabled={busy}
                  aria-label={t.edit + ' · ' + dateLabel(r.dueAt)}
                  aria-expanded={editing === r.id}
                  onClick={() => edit(editing === r.id ? undefined : r.id)}
                >
                  <time dateTime={r.dueAt}>{dateLabel(r.dueAt)}</time>
                  <Icon name="edit" />
                </button>
                {note && (
                  <small>
                    {!r.enabled
                      ? t.paused
                      : r.evidence
                        ? t.autoTime + ' · ' + r.evidence
                        : t.personal}
                  </small>
                )}
              </div>
              <button
                type="button"
                className="reminder-switch"
                role="switch"
                aria-label={t.reminder + ' · ' + title + ' · ' + dateLabel(r.dueAt)}
                aria-checked={r.enabled}
                disabled={busy}
                onClick={() => void change(r)}
              >
                <span />
              </button>
            </div>
            {editing === r.id && (
              <>
                <TimeForm
                  initial={r.dueAt}
                  busy={busy}
                  save={(utc) => void change(r, utc)}
                  close={() => edit(undefined)}
                />
                {!r.evidence && (
                  <button
                    type="button"
                    className="remove-reminder"
                    disabled={busy}
                    onClick={() => void change(r, undefined, true)}
                  >
                    {t.remove}
                  </button>
                )}
              </>
            )}
          </div>
        );
      })}
      {note &&
        (editing === 0 ? (
          <TimeForm
            busy={busy}
            save={(utc) => void change(undefined, utc)}
            close={() => edit(undefined)}
          />
        ) : (
          <button type="button" className="add-reminder" onClick={() => edit(0)}>
            <Icon name="plus" />
            {t.add}
          </button>
        ))}
      <p role="alert">{error}</p>
    </>
  );
}

function Agenda({
  items,
  failed,
  close,
  open,
  now,
}: {
  items: Reminder[];
  failed: boolean;
  close: () => void;
  open: Open;
  now: number;
}) {
  const t = labels[language],
    ref = useDialog();
  const [error, fail] = useState(false);
  async function visit(id: number) {
    try {
      await open(id);
      close();
    } catch {
      fail(true);
      updateReminders();
    }
  }
  return (
    <dialog className="agenda" ref={ref} aria-labelledby="agenda-title" onClose={close}>
      <div className="agenda-head">
        <h2 id="agenda-title">
          <Icon name="bell" />
          {t.reminders}
        </h2>
        <button type="button" aria-label={t.close} onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      {failed && (
        <button type="button" onClick={updateReminders}>
          {t.offline}
        </button>
      )}
      {error && <p role="alert">{t.stale}</p>}
      {!items.length && !failed && (
        <div className="agenda-empty">
          <strong>{t.empty}</strong>
          <p>{t.emptyHint}</p>
        </div>
      )}
      {[true, false].map((due) => {
        const group = items.filter((r) => r.enabled && Date.parse(r.dueAt) <= now === due);
        return group.length ? (
          <section key={String(due)}>
            <h3>{due ? t.due : t.upcoming}</h3>
            <ReminderRows items={group} open={visit} />
          </section>
        ) : null;
      })}
      {items.some((r) => !r.enabled) && (
        <section>
          <h3>{t.off}</h3>
          <ReminderRows items={items.filter((r) => !r.enabled)} open={visit} />
        </section>
      )}
      {items.length === 100 && <p>{t.more}</p>}
      <p className="agenda-help">{t.help}</p>
    </dialog>
  );
}

export function ReminderCenter({ open, visible }: { open: Open; visible: boolean }) {
  const [show, set] = useState(false),
    [now, tick] = useState(Date.now),
    [seen, dismiss] = useState('');
  const t = labels[language];
  const { items, failed } = useReminders(undefined, show);
  const active = items.filter((r) => r.enabled);
  const due = active.filter((r) => Date.parse(r.dueAt) <= now);
  const key = due.map((r) => r.id + '-' + r.revision).join(',');
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);
  const view = () => {
    dismiss(key);
    set(true);
    updateReminders();
  };
  return (
    <>
      {visible && (
        <button type="button" id="reminders-open" onClick={view} data-due={due.length > 0}>
          <Icon name="bell" />
          <span>{t.reminders}</span>
          {!!active.length && <b>{due.length || active.length}</b>}
        </button>
      )}
      {!failed &&
        !!key &&
        key !== seen &&
        !show &&
        createPortal(
          <div className="due-alert" role="status">
            <button type="button" onClick={view}>
              <Icon name="bell" />
              {t.due} · {due.length}
            </button>
            <button type="button" aria-label={t.dismiss} onClick={() => dismiss(key)}>
              <Icon name="close" />
            </button>
          </div>,
          document.body,
        )}
      {show &&
        createPortal(
          <Agenda items={items} now={now} open={open} close={() => set(false)} failed={failed} />,
          document.body,
        )}
    </>
  );
}

export function Organizer({
  note,
  custom,
  changed,
  open,
}: {
  note: Note;
  custom: string[];
  changed: () => void;
  open: Open;
}) {
  const [related, set] = useState<Related[]>([]),
    [error, fail] = useState(false);
  const { items, failed } = useReminders(note);
  const t = labels[language];
  useEffect(() => {
    const abort = new AbortController();
    read<Related[]>(
      endpoint + '/' + note.id + '/related',
      AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]),
    )
      .then((entries) => {
        if (!abort.signal.aborted && Array.isArray(entries)) set(entries);
      })
      .catch(() => {
        if (!abort.signal.aborted) set([]);
      });
    return () => abort.abort();
  }, [note.id, note.revision, note.organized]);
  return (
    <div className="organizer">
      <PurposePicker note={note} custom={custom} changed={changed} />
      <PlacePin note={note} />
      <section className="note-agenda">
        <h3>
          <Icon name="bell" />
          {t.reminders}
        </h3>
        {failed && (
          <button type="button" onClick={updateReminders}>
            {t.offline}
          </button>
        )}
        <ReminderRows items={items} note={note} />
      </section>
      {!!related.length && (
        <section className="related">
          <h3>
            <Icon name="link" />
            {t.related}
          </h3>
          {related.map((r) => (
            <button key={r.id} type="button" onClick={() => open(r.id).catch(() => fail(true))}>
              {photoTitle(r)}
              <Icon name="open" />
            </button>
          ))}
          {error && <p role="alert">{t.stale}</p>}
        </section>
      )}
    </div>
  );
}
