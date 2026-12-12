import { useEffect, useRef, useState } from 'react';
import { correctionPayload, type EditorRecord, type Feedback, type Source } from './model';
import { Action, Icon, useLabels } from './feedbackControls';
import { findNotes, saveFeedback, type Label } from './feedbackApi';

interface EditorProps {
  record: EditorRecord;
  allowFlag: boolean;
  busy: boolean;
  notice: Label | null;
  setNotice: (label: Label | null) => void;
  openNote: (id: number) => void;
  save: (operation: () => Promise<Feedback>) => void;
  close: () => void;
}

// Lazy search. A new query or a closed dialog invalidates any previous request.
function useCandidates(query: string | null, retry: number) {
  const [results, setResults] = useState<Source[] | 'failed' | 'loading'>('loading');
  useEffect(() => {
    if (query === null) return;
    const controller = new AbortController();
    setResults('loading');
    const timer = setTimeout(
      async () => {
        try {
          const notes = await findNotes(query, controller.signal);
          if (!controller.signal.aborted) setResults(notes);
        } catch {
          if (!controller.signal.aborted) setResults('failed');
        }
      },
      query ? 180 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, retry]);
  return results;
}

export function CorrectionEditor({
  record,
  allowFlag,
  busy,
  notice,
  setNotice,
  openNote,
  save,
  close,
}: EditorProps) {
  const labels = useLabels();
  const [sources, setSources] = useState(record.sources);
  const [excluded, setExcluded] = useState(record.rejected);
  const [query, setQuery] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const results = useCandidates(query, refresh);
  const search = useRef<HTMLInputElement>(null);
  const answer = useRef<HTMLTextAreaElement>(null);
  const reason = useRef<HTMLTextAreaElement>(null);

  function pick(note: Source, add: boolean) {
    if (add && sources.length >= 100) return setNotice('max');
    setNotice(null);
    if (add) {
      setSources([...sources, note]);
      setExcluded(excluded.filter((n) => n.id !== note.id));
    } else {
      setSources(sources.filter((n) => n.id !== note.id));
      // Removing a newly added suggestion just undoes that selection.
      if ([...record.sources, ...record.rejected].some((n) => n.id === note.id))
        setExcluded([...excluded, note]);
    }
    search.current?.focus({ preventScroll: true });
  }

  function option(note: Source, mode: 'add' | 'remove' | 'restore') {
    return (
      <div key={note.id} className="feedback-option">
        <button
          type="button"
          className="feedback-preview"
          title={labels.preview}
          onClick={() => openNote(note.id)}
        >
          <strong>{note.title}</strong>
          <Icon name="open" />
          {note.excerpt && <small>{note.excerpt}</small>}
        </button>
        <Action
          action={mode}
          label={mode}
          icon={mode === 'remove' ? 'close' : 'add'}
          aria-label={labels[mode] + ' ' + note.title}
          onClick={() => pick(note, mode !== 'remove')}
        />
      </div>
    );
  }

  function suggestions() {
    if (query === null) return null;
    if (results === 'loading') return <p className="feedback-hint">{labels.loading}</p>;
    if (results === 'failed')
      return (
        <>
          <p className="feedback-hint">{labels.failed}</p>
          <Action action="refresh" label="refresh" onClick={() => setRefresh(refresh + 1)} />
        </>
      );
    const items = results.filter((note) => !sources.some((n) => n.id === note.id));
    return (
      <>
        {items.map((note) => option(note, 'add'))}
        {!items.length && (
          <p className="feedback-hint">{results.length ? labels.allAdded : labels.noNotes}</p>
        )}
        {results.length === 50 && <p className="feedback-hint">{labels.more}</p>}
      </>
    );
  }

  function submit(flag: boolean) {
    const input = answer.current!.value.trim();
    if (!flag && !input && !sources.length) {
      setNotice('emptyHint');
      answer.current?.focus();
      return;
    }
    const payload = correctionPayload(record, sources, excluded, input, reason.current!.value, flag);
    save(() => saveFeedback(payload, record.id));
  }

  return (
    <>
      <div className="feedback-body" inert={busy}>
        <p className="feedback-prompt">{record.question}</p>
        {record.stale ? (
          <p className="feedback-notice">{labels.stale}</p>
        ) : (
          <p className="feedback-hint">{labels.help}</p>
        )}
        <label className="feedback-label" htmlFor="feedback-answer">
          {labels.answer}
        </label>
        <textarea
          className="feedback-field"
          id="feedback-answer"
          rows={2}
          maxLength={2000}
          ref={answer}
          placeholder={labels.placeholder}
          defaultValue={record.answer || ''}
        />
        <h3 className="feedback-label">{labels.sources}</h3>
        <div className="feedback-sources" id="feedback-sources">
          {sources.map((note) => option(note, 'remove'))}
          {!sources.length && <p className="feedback-hint">{labels.noSources}</p>}
        </div>
        <div className="feedback-excluded">
          {excluded.length > 0 && <h3 className="feedback-label">{labels.rejected}</h3>}
          {excluded.map((note) => option(note, 'restore'))}
        </div>
        <label className="feedback-label" htmlFor="feedback-search">
          {labels.find}
        </label>
        <input
          id="feedback-search"
          ref={search}
          className="feedback-field"
          type="search"
          placeholder={labels.search}
          maxLength={100}
          autoComplete="off"
          onFocus={() => setQuery((q) => q ?? '')}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
        <div id="feedback-suggestions" className="feedback-suggestions">
          {suggestions()}
        </div>
        <details id="feedback-more" className="feedback-more" open={Boolean(record.reason)}>
          <summary>{labels.reason}</summary>
          <textarea
            id="feedback-reason"
            ref={reason}
            className="feedback-field"
            aria-label={labels.reason}
            rows={2}
            maxLength={1000}
            placeholder={labels.reasonHint}
            defaultValue={record.reason || ''}
          />
        </details>
      </div>
      <p className="feedback-status" role="status">
        {notice && labels[notice]}
      </p>
      <div className="feedback-footer" inert={busy}>
        {allowFlag ? (
          <Action id="feedback-flag" action="flag" label="flag" onClick={() => submit(true)} />
        ) : (
          <Action action="discard" label="discard" onClick={close} />
        )}
        <Action id="feedback-save" action="save" label="save" onClick={() => submit(false)} />
      </div>
    </>
  );
}
