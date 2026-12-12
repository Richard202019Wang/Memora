import { useEffect, useRef, useState, type FormEvent } from 'react';
import { language, photoTitle, write, endpoint, text } from './client';
import { decodeNote, urlOf } from './files';
import { ImportBar, MediaPanel, type Kind } from './Media';
import { Photo } from './Photo';
import { useDialog } from './hooks';
import type { Note } from './types';

export function Editor({
  note,
  close,
  saved,
}: {
  note?: Note;
  close: () => void;
  saved: (id: number) => void;
}) {
  const dialog = useDialog();
  const titleRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState(note ? photoTitle(note) : '');
  const [body, setBody] = useState(note?.content ?? '');
  const [file, setFile] = useState<File>();
  const [url, setUrl] = useState('');
  const [kind, select] = useState<Kind>();
  const [voice, setVoice] = useState(false);
  const [drag, setDrag] = useState(false);
  const [busy, wait] = useState(false);
  const [status, report] = useState('');
  const draftVersion = useRef(0);
  useEffect(() => {
    if (!file) {
      setUrl('');
      return;
    }
    const src = URL.createObjectURL(file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  function image(next?: File) {
    if (busy) return;
    if (next && next.size > 10 * 1024 * 1024) return report('imageSize');
    if (next && !['image/png', 'image/jpeg'].includes(next.type)) return report('imageType');
    draftVersion.current++;
    report('');
    setFile(next);
  }
  function fill(name: string, content: string) {
    select(undefined);
    if (title || body || file || busy) return report('importBusy');
    setTitle(name.length <= 120 ? name : '');
    setBody(content);
    setVoice(kind === 'voice');
    report('');
    requestAnimationFrame(() => titleRef.current?.focus());
  }
  async function decode(incoming: File) {
    if (title || body || busy || note || file) return report('importBusy');
    const request = ++draftVersion.current;
    try {
      const result = await decodeNote(incoming, false);
      if (request === draftVersion.current) fill(result.title, result.content);
    } catch {
      if (request === draftVersion.current) report('importError');
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (!file && (!title.trim() || !(body.trim() || note?.hasImage))) return report('required');
    draftVersion.current++;
    wait(true);
    report(file ? 'uploading' : '');
    const original = !file && note?.hasImage && title === photoTitle(note) ? note.title : title;
    const data = { title: original, content: body, ...(voice ? { voice: true } : {}) };
    let payload: FormData | typeof data = data;
    if (file) {
      payload = new FormData();
      payload.set('image', file);
      payload.set('language', language);
      for (const [key, value] of Object.entries(data)) payload.set(key, String(value));
    }
    try {
      const result = note
        ? await write(endpoint + '/' + note.id, 'PUT', payload)
        : await write(endpoint, 'POST', payload);
      if (!result.ok)
        return report(
          (
            { 413: 'imageSize', 415: 'imageType', 422: 'invalidPhoto', 507: 'quotaExceeded' } as Record<
              number,
              string
            >
          )[result.status] || 'saveError',
        );
      saved((await result.json()).id);
    } catch {
      report('saveError');
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <dialog
        id="composer"
        ref={dialog}
        aria-labelledby="editor-heading"
        onClose={close}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <div className="reader-top">
          <h2 id="editor-heading">{text(note ? 'change' : 'compose')}</h2>
          <button id="close-editor" type="button" disabled={busy} onClick={close}>
            <span aria-hidden="true">×</span>
            <span className="sr-only">{text('closeSource')}</span>
          </button>
        </div>
        <form
          id="editor"
          onSubmit={submit}
          onPaste={(e) => {
            const item = Array.from(e.clipboardData.items)
              .find((i) => i.kind === 'file' && i.type.startsWith('image/'))
              ?.getAsFile();
            if (item) {
              e.preventDefault();
              image(item);
            }
          }}
          onInput={() => {
            draftVersion.current++;
            report('');
          }}
        >
          <input
            autoFocus
            ref={titleRef}
            name="title"
            disabled={busy}
            maxLength={120}
            placeholder={text('title')}
            aria-label={text('title')}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <textarea
            name="content"
            disabled={busy}
            maxLength={10000}
            placeholder={text('body')}
            aria-label={text('body')}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          {!note && (
            <ImportBar
              disabled={busy}
              decode={decode}
              choose={(kind) => {
                if (title || body || file) return report('importBusy');
                draftVersion.current++;
                select(kind);
              }}
            />
          )}
          <label
            className={'photo-picker' + (drag ? ' drag-over' : '')}
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(!busy);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              if (e.dataTransfer.files[0]) image(e.dataTransfer.files[0]);
            }}
          >
            <span className="upload-symbol">
              <svg
                className="icon"
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4 3h16v18H4zM4 17l5-5 4 4 3-3 4 4M16 8h.01" />
              </svg>
            </span>
            <span className="upload-copy">
              <strong>{text('attachImage')}</strong>
              <small>{text('pasteHint')}</small>
            </span>
            <input
              type="file"
              id="photo-file"
              accept="image/png,image/jpeg"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) image(file);
              }}
            />
          </label>
          <div id="photo-draft">
            {file && url ? (
              <>
                <img src={url} alt={file.name} />
                <button type="button" disabled={busy} onClick={() => image()}>
                  {text('discardPhoto')}
                </button>
              </>
            ) : (
              note && <Photo note={note} />
            )}
          </div>
          <div className="actions">
            <span id="status" role="status">
              {text(status)}
            </span>
            <button id="cancel" type="button" disabled={busy} onClick={close}>
              {text('cancel')}
            </button>
            <button id="save" type="submit" disabled={busy}>
              {text(note ? 'update' : 'save')}
            </button>
          </div>
        </form>
      </dialog>
      {kind && <MediaPanel kind={kind} close={() => select(undefined)} fill={fill} />}
    </>
  );
}

export function Reader({
  note,
  close,
  edit,
  removed,
}: {
  note: Note;
  close: () => void;
  edit: () => void;
  removed: () => void;
}) {
  const dialog = useDialog(),
    confirm = useRef<HTMLDialogElement>(null);
  const [busy, wait] = useState(false),
    [error, report] = useState(false);
  const link = urlOf(note.content.trim());
  async function remove() {
    wait(true);
    report(false);
    try {
      if (!(await write(endpoint + '/' + note.id, 'DELETE')).ok) throw new Error();
      removed();
    } catch {
      report(true);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <dialog
        ref={dialog}
        id="note-reader"
        aria-labelledby="reader-title"
        onClose={close}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <div className="reader-top">
          <time id="reader-date" dateTime={note.createdAt}>
            {new Intl.DateTimeFormat(language, { dateStyle: 'long' }).format(new Date(note.createdAt))}
          </time>
          <button disabled={busy} type="button" id="close-reader" onClick={close}>
            <span aria-hidden="true">×</span>
            <span className="sr-only">{text('closeSource')}</span>
          </button>
        </div>
        <div className="reader-page">
          <h2 id="reader-title">{photoTitle(note)}</h2>
          <p id="reader-body">
            {link ? (
              <a className="media-link" target="_blank" rel="noopener noreferrer nofollow" href={link.href}>
                {link.href}
              </a>
            ) : (
              note.content
            )}
          </p>
          <div id="reader-media">
            <Photo note={note} />
          </div>
        </div>
        {error && <p role="alert">{text('failure')}</p>}
        <div className="actions">
          <button disabled={busy} type="button" id="delete-note" onClick={() => confirm.current?.showModal()}>
            {text('remove')}
          </button>
          <button type="button" className="primary" disabled={busy} id="edit-note" onClick={edit}>
            {text('edit')}
          </button>
        </div>
      </dialog>
      <dialog id="delete-dialog" ref={confirm} aria-labelledby="delete-heading">
        <form method="dialog">
          <h2 id="delete-heading">{text('confirm')}</h2>
          <p id="delete-target">{photoTitle(note)}</p>
          <div className="actions">
            <button value="cancel">{text('cancel')}</button>
            <button id="confirm-delete" value="delete" onClick={remove}>
              {text('remove')}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
