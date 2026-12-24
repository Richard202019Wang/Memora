import { useEffect, useState } from 'react';
import { endpoint, language, photoTitle, read, text, write } from '../client';
import { urlOf } from '../files';
import { useDialog } from '../hooks';
import { Photo } from '../Photo';
import { Editor } from '../Editor';
import { Origin } from '../Connections';
import { Glyph, Grip, Highlight, label } from '../ReaderControls';
import type { Note, Locator } from '../types';

export type Target = {
  id: number;
  location?: Locator;
  match?: string;
  revision?: number;
  selection?: string;
};
type Props = Target & { close: () => void; inline: boolean };
function Sheet({ children, close }: { children: React.ReactNode; close: () => void }) {
  const ref = useDialog();
  return (
    <dialog id="source-dialog" aria-labelledby="source-title" ref={ref} onClose={close}>
      <Grip close={close} />
      {children}
    </dialog>
  );
}
export function SourceReader({ id, location, match, revision, close, inline }: Props) {
  const [note, setNote] = useState<Note>();
  const [missing, fail] = useState(false);
  const [editing, edit] = useState(false);
  const [generation, reload] = useState(0);
  const [busy, wait] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    read<Note>(endpoint + '/' + id, AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
      .then((n) => {
        if (!controller.signal.aborted) setNote(n);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [id, generation]);
  useEffect(() => {
    if (!inline) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) close();
    };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [inline, close]);
  async function toggle() {
    if (!note || busy) return;
    wait(true);
    setError(false);
    try {
      const res = await write(endpoint + '/' + id + '/favorite', 'PUT', { favorite: !note.favorite });
      if (!res.ok) throw Error();
      setNote((current) => current && { ...current, favorite: !note.favorite });
      document.dispatchEvent(new Event('memora:refresh'));
    } catch {
      setError(true);
    } finally {
      wait(false);
    }
  }
  const stale = revision != null && note && note.revision !== revision;
  const link = urlOf(note?.content.trim() ?? '');
  const contents = (
    <div className="source-inner">
      <div className="source-bar">
        {note && (
          <time dateTime={note.createdAt}>
            <Glyph name="calendar" />
            {new Intl.DateTimeFormat(language, { dateStyle: 'long' }).format(new Date(note.createdAt))}
          </time>
        )}
        {note && (
          <>
            <button
              type="button"
              aria-pressed={!!note.favorite}
              aria-label={text('favoriteLabel')}
              disabled={busy}
              onClick={toggle}
            >
              <Glyph name="heart" />
            </button>
            <button type="button" aria-label={text('edit')} onClick={() => edit(true)}>
              <Glyph name="edit" />
            </button>
          </>
        )}
        <button type="button" className="close-panel" aria-label={text('closeSource')} onClick={close}>
          <Glyph name="close" />
        </button>
      </div>
      {error && <p role="alert">{text('favoriteError')}</p>}
      <h2 id="source-title">{note ? photoTitle(note) : text(missing ? 'sourceMissing' : 'loading')}</h2>
      {note?.source && <Origin source={note.source} />}
      {stale && (
        <p role="status">
          {label('This note has changed. Showing the latest version.', '此笔记已更新，以下为最新版本。')}
        </p>
      )}
      {note?.content && (
        <p className="source-copy">
          {link ? (
            <a className="media-link" href={link.href} target="_blank" rel="noopener noreferrer nofollow">
              {link.href}
            </a>
          ) : (
            <Highlight body={note.content} match={stale || location ? undefined : match} />
          )}
        </p>
      )}
      <div id="source-image">
        {note && (
          <Photo
            key={generation}
            note={note}
            location={stale ? undefined : location}
            match={stale ? undefined : match}
          />
        )}
      </div>
      {editing && note && (
        <Editor
          note={note}
          close={() => edit(false)}
          saved={() => {
            edit(false);
            setNote(undefined);
            reload((g) => g + 1);
            document.dispatchEvent(new Event('memora:refresh'));
          }}
        />
      )}
    </div>
  );
  return inline ? (
    <aside id="source-dialog" aria-labelledby="source-title">
      {contents}
    </aside>
  ) : (
    <Sheet close={close}>{contents}</Sheet>
  );
}
