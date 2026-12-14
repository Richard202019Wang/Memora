import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CorrectionEditor } from './CorrectionEditor';
import { Action, FeedbackLanguage, Icon, useLabels } from './feedbackControls';
import { deleteFeedback, failure, listFeedback, saveFeedback, type Label } from './feedbackApi';
import {
  citedSources,
  matchedCorrection,
  recordForTurn,
  sourceVersions,
  type EditorRecord,
  type Feedback,
  type Turn,
} from './model';

export type FeedbackTarget = { turn: Turn; flag: boolean } | 'history';
type Update = (record: Feedback, deleted?: boolean) => void;

export function Provenance({ turn }: { turn: Turn }) {
  const labels = useLabels();
  const correction = turn.answer.correction;
  if (!correction) return null;
  return (
    <div className="feedback-provenance">
      <strong className="feedback-attribution">
        <Icon name="edit" />
        {correction.answer ? labels.corrected : labels.applied}
      </strong>
      {correction.answer && <p className="feedback-written">{correction.answer}</p>}
      {correction.question !== turn.question && (
        <p className="feedback-hint">{labels.match + ' · ' + correction.question}</p>
      )}
      {turn.correctionNotice && <p className="feedback-notice">{labels[turn.correctionNotice]}</p>}
    </div>
  );
}

interface ActionsProps {
  review: (turn: Turn) => void;
  busy: boolean;
  turn: Turn;
  update: Update;
  openFeedback: (target: FeedbackTarget) => void;
}

export function FeedbackActions({ turn, update, openFeedback, review, busy }: ActionsProps) {
  const labels = useLabels();
  const [voting, setVoting] = useState(false);
  const [error, setError] = useState<Label | null>(null);
  const match = matchedCorrection(turn);
  const applied = match || turn.feedback?.kind === 'correction';
  const skipped = turn.answer.correction && !match && turn.feedback?.kind === 'incorrect';
  const notice = error || (skipped ? 'skipped' : turn.feedbackNotice);

  async function vote(kind: 'helpful' | 'incorrect') {
    setVoting(true);
    setError(null);
    try {
      const sources = citedSources(turn.answer);
      const ids = sources.map((n) => n.id);
      const payload = {
        question: turn.question,
        kind,
        sourceVersions: sourceVersions(sources),
        [kind === 'helpful' ? 'sourceIds' : 'rejectedIds']: ids,
      };
      update(await saveFeedback(payload));
    } catch (err) {
      setError(failure(err));
    } finally {
      setVoting(false);
    }
  }

  function edit(flag: boolean) {
    setError(null);
    openFeedback({ turn, flag });
  }

  return (
    <>
      <div className="feedback-actions">
        {match && match.question !== turn.question ? (
          <Action
            action="mismatch"
            label="mismatch"
            icon="close"
            disabled={voting}
            onClick={() => vote('incorrect')}
          />
        ) : (
          !applied && (
            <>
              <Action
                action="helpful"
                label="helpful"
                icon="helpful"
                disabled={voting}
                aria-pressed={turn.feedback?.kind === 'helpful'}
                onClick={() => vote('helpful')}
              />
              <Action
                action="incorrect"
                label="incorrect"
                icon="incorrect"
                disabled={voting}
                aria-pressed={turn.feedback?.kind === 'incorrect'}
                onClick={() => vote('incorrect')}
              />
            </>
          )
        )}
        {!turn.scanAll && (
          <Action
            action="review"
            label="review"
            icon="review"
            disabled={voting || busy}
            onClick={() => review(turn)}
          />
        )}
        <Action
          action="edit"
          label={applied ? 'editCorrection' : 'correct'}
          icon="edit"
          disabled={voting}
          onClick={() => edit(false)}
        />
      </div>
      <p className="feedback-status" role="status">
        {notice && labels[notice]}
      </p>
    </>
  );
}

interface HistoryProps {
  record: Feedback;
  edit: (record: Feedback) => void;
  remove: (record: Feedback) => void;
}

function HistoryRow({ record, edit, remove }: HistoryProps) {
  const labels = useLabels();
  const locale = useContext(FeedbackLanguage);
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="feedback-record">
      <div className="feedback-meta">
        <span className="feedback-kind">{labels[record.kind]}</span>
        <time className="feedback-time" dateTime={record.updatedAt}>
          {new Date(record.updatedAt).toLocaleDateString(locale, { dateStyle: 'medium' })}
        </time>
      </div>
      <h3 className="feedback-question">{record.question}</h3>
      {record.answer && <p className="feedback-written">{record.answer}</p>}
      {record.kind === 'correction' && record.stale && <p className="feedback-notice">{labels.stale}</p>}
      <div className="feedback-controls">
        {confirming ? (
          <>
            <Action
              key="confirm"
              action="confirm"
              label="confirm"
              autoFocus
              onClick={() => remove(record)}
            />
            <Action action="discard" label="discard" onClick={() => setConfirming(false)} />
          </>
        ) : (
          <>
            <Action key="edit" action="edit" label="edit" icon="edit" onClick={() => edit(record)} />
            <Action action="delete" label="delete" onClick={() => setConfirming(true)} />
          </>
        )}
      </div>
    </div>
  );
}

interface DialogProps {
  target: FeedbackTarget;
  update: Update;
  openNote: (id: number) => void;
  onClose: () => void;
}

export function FeedbackDialog({ target, update, openNote, onClose }: DialogProps) {
  const labels = useLabels();
  const modal = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [editor, setEditor] = useState<EditorRecord | null>(null);
  const [history, setHistory] = useState<Feedback[] | null>(null);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Label | null>('loading');

  useLayoutEffect(() => {
    modal.current!.showModal();
    close.current?.focus({ preventScroll: true });
  }, [editor]);

  useEffect(() => {
    const controller = new AbortController();
    setNotice('loading');
    listFeedback(controller.signal)
      .then((records) => {
        if (controller.signal.aborted) return;
        if (target === 'history') setHistory(records);
        else setEditor(recordForTurn(target.turn, records));
        setNotice(null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setNotice('unavailable');
      });
    return () => controller.abort();
  }, [target, retry]);

  async function persist(operation: () => Promise<Feedback>, deleting = false) {
    if (busy) return;
    setBusy(true);
    setNotice('saving');
    try {
      const result = await operation();
      update(result, deleting);
      if (deleting) {
        setHistory((rows) => rows?.filter((row) => row.id !== result.id) ?? null);
        setNotice(null);
      } else modal.current?.close();
    } catch (error) {
      setNotice(failure(error));
    } finally {
      setBusy(false);
    }
  }

  const dismiss = () => modal.current?.close();
  const heading = editor?.id
    ? labels.editCorrection
    : editor || target !== 'history'
      ? labels.correct
      : labels.history;
  return (
    <dialog
      ref={modal}
      id="feedback-dialog"
      className="feedback-dialog"
      aria-labelledby="feedback-title"
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      onClose={onClose}
    >
      <div className="feedback-heading">
        <h2 id="feedback-title" className="feedback-title">
          {heading}
        </h2>
        <button
          type="button"
          className="feedback-close"
          id="feedback-close"
          ref={close}
          aria-label={labels.close}
          disabled={busy}
          onClick={dismiss}
        >
          <Icon name="close" />
        </button>
      </div>
      {editor ? (
        <CorrectionEditor
          record={editor}
          busy={busy}
          openNote={openNote}
          save={persist}
          close={dismiss}
          allowFlag={target !== 'history' && target.flag && editor.kind !== 'correction'}
          notice={notice}
          setNotice={setNotice}
        />
      ) : (
        <>
          {history && (
            <div className="feedback-body" inert={busy}>
              <p className="feedback-hint">{labels.intro}</p>
              {!history.length && <p className="feedback-empty">{labels.empty}</p>}
              {history.map((row) => (
                <HistoryRow
                  key={row.id}
                  record={row}
                  edit={(entry) => {
                    setNotice(null);
                    setEditor(entry);
                  }}
                  remove={(entry) =>
                    persist(async () => {
                      await deleteFeedback(entry);
                      return entry;
                    }, true)
                  }
                />
              ))}
            </div>
          )}
          <p className="feedback-status" role="status">
            {notice && labels[notice]}
          </p>
          {notice === 'unavailable' && (
            <div className="feedback-footer">
              <Action action="refresh" label="refresh" onClick={() => setRetry(retry + 1)} />
            </div>
          )}
        </>
      )}
    </dialog>
  );
}
