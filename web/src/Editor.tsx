import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Organizer, Icon } from './Organizer';
import { labels } from './organization';
import { language, photoTitle, write, endpoint, text, read } from './client';
import { decodeNote, urlOf } from './files';
import { ImportBar, MediaPanel, type Kind } from './Media';
import { AttachmentTray } from './AttachmentTray';
import {
  addedFile,
  attachmentForm,
  chooseCover,
  drafts,
  validateAssets,
  type DraftAsset,
} from './attachments';
import { Photo } from './Photo';
import { Grip } from './ReaderControls';
import { Origin } from './Connections';
import { useDialog } from './hooks';
import type { Note } from './types';

function notePath(note: Note, multipart = false) {
  const version = !multipart && note.editRevision != null ? '?revision=' + note.editRevision : '';
  return endpoint + '/' + note.id + version;
}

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
  const [assets, setAssets] = useState(() => drafts(note?.attachments));
  const [kind, select] = useState<Kind>();

  const [drag, setDrag] = useState(false);
  const [busy, wait] = useState(false);
  const [status, report] = useState('');
  const draftVersion = useRef(0);
  function change(items: DraftAsset[]) {
    if (busy) return;
    const error = validateAssets(items);
    if (error) return report(error);
    draftVersion.current++;
    setAssets(chooseCover(items));
    report('');
  }
  function images(files: File[]) {
    if (files.length) change([...assets, ...files.map((file) => addedFile(file, 'image'))]);
  }
  function fill(name: string, content: string, asset?: DraftAsset) {
    select(undefined);
    if (busy) return;
    if (asset) {
      const next = [...assets, asset];
      const error = validateAssets(next);
      if (error) return report(error);
      change(next);
      // Keep the title blank so a captured article can supply its real heading.
      return;
    } else if (kind === 'link' && (body || title || note || assets.length)) {
      const joined = body.trim() ? body + '\n' + content : content;
      if (joined.length > 10000) return report('importBusy');
      setBody(joined);
      if (!title.trim() && !assets.length) setTitle(name.slice(0, 120));
      return;
    }
    setTitle(name.length <= 120 ? name : '');
    setBody(content);
    report('');
    requestAnimationFrame(() => titleRef.current?.focus());
  }
  async function decode(incoming: File) {
    if (title || body || busy || note || assets.length) return report('importBusy');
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
    if (!assets.length && (!title.trim() || !body.trim())) return report('required');
    draftVersion.current++;
    wait(true);
    report(assets.length ? 'uploading' : '');
    const original = note && title === photoTitle(note) ? note.title : title;
    const payload =
      assets.length || note?.attachments?.length
        ? attachmentForm(assets, original, body, language, note?.editRevision ?? note?.revision)
        : { title: original, content: body };
    try {
      if (payload instanceof FormData && note && original === note.title)
        payload.set('titleUnchanged', 'true');
      const result = note
        ? await write(notePath(note, payload instanceof FormData), 'PUT', payload)
        : await write(endpoint, 'POST', payload);
      if (!result.ok)
        return report(
          (
            {
              400: 'invalidFile',
              409: 'changedNote',
              413: 'tooManyFiles',
              415: 'invalidFile',
              422: 'invalidFile',
              507: 'quotaExceeded',
            } as Record<number, string>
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
            const files = Array.from(e.clipboardData.items)
              .filter((i) => i.kind === 'file' && i.type.startsWith('image/'))
              .map((i) => i.getAsFile())
              .filter((f): f is File => !!f);
            if (files.length) {
              e.preventDefault();
              images(files);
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
          {
            <ImportBar
              disabled={busy}
              decode={decode}
              choose={(kind) => {
                draftVersion.current++;
                select(kind);
              }}
            />
          }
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
              images(Array.from(e.dataTransfer.files));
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
              multiple
              accept="image/png,image/jpeg,image/webp"
              disabled={busy}
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                images(files);
              }}
            />
          </label>
          <div id="photo-draft">
            <AttachmentTray items={assets} change={change} noteId={note?.id} busy={busy} />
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
  note: initial,
  custom,
  open,
  back,
  changed,
  close,
  edit,
  removed,
}: {
  note: Note;
  custom: string[];
  open: (id: number) => Promise<void>;
  back?: () => Promise<void>;
  changed: () => void;
  close: () => void;
  edit: (note: Note) => void;
  removed: () => void;
}) {
  const dialog = useDialog(),
    confirm = useRef<HTMLDialogElement>(null);
  const [busy, wait] = useState(false),
    [error, report] = useState('');
  const [current, setCurrent] = useState<Note>();
  const [reload, request] = useState(0);
  const note =
    current &&
    (current.revision ?? 0) >= (initial.revision ?? 0) &&
    (current.purposeRevision ?? 0) >= (initial.purposeRevision ?? 0)
      ? current
      : initial;
  useEffect(() => {
    let active = true,
      timer: number;
    let interval = 5000;
    async function sync() {
      try {
        const fresh = await read<Note>(endpoint + '/' + initial.id);
        if (!active || fresh.id !== initial.id) return;
        setCurrent(fresh);
        if (fresh.organized === false) {
          timer = window.setTimeout(sync, interval);
          interval = Math.min(60000, interval * 1.5);
        }
      } catch {
        if (active) report('failure');
      }
    }
    void sync();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [initial.id, initial.revision, initial.purposeRevision, reload]);
  const link = urlOf(note.content.trim());
  async function remove() {
    wait(true);
    report('');
    try {
      const response = await write(notePath(note), 'DELETE');
      if (response.status === 409) return report('deleteChanged');
      if (!response.ok) throw new Error();
      removed();
    } catch {
      report('failure');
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
        <Grip
          close={() => {
            if (!busy) close();
          }}
        />
        <div className="reader-top">
          {back && (
            <button
              className="note-back"
              type="button"
              onClick={() => back().catch(() => report('failure'))}
            >
              <Icon name="back" />
              {labels[language].back}
            </button>
          )}
          <time id="reader-date" dateTime={note.createdAt}>
            {new Intl.DateTimeFormat(language, { dateStyle: 'long' }).format(
              new Date(note.createdAt),
            )}
          </time>
          <button disabled={busy} type="button" id="close-reader" onClick={close}>
            <span aria-hidden="true">×</span>
            <span className="sr-only">{text('closeSource')}</span>
          </button>
        </div>
        <div className="reader-page">
          <h2 id="reader-title">{photoTitle(note)}</h2>
          {note.source && <Origin source={note.source} />}
          <p id="reader-body">
            {link ? (
              <a
                className="media-link"
                target="_blank"
                rel="noopener noreferrer nofollow"
                href={link.href}
              >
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
        <Organizer
          note={note}
          custom={custom}
          open={open}
          changed={() => {
            request((v) => v + 1);
            changed();
          }}
        />
        {error && <p role="alert">{text(error)}</p>}
        <div className="actions">
          <button
            disabled={busy}
            type="button"
            id="delete-note"
            onClick={() => confirm.current?.showModal()}
          >
            {text('remove')}
          </button>
          <button
            type="button"
            className="primary"
            disabled={busy}
            id="edit-note"
            onClick={() => edit(note)}
          >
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
