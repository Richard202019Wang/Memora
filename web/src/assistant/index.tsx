import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { csrfToken, endpoint, language, photoDescription, photoTitle, read, text } from '../client';
import { urlOf } from '../files';
import { useDialog } from '../hooks';
import { Photo } from '../Photo';
import { referenceLabel } from '../attachments';
import type { Note, Locator } from '../types';
import { Action, FeedbackLanguage } from './feedbackControls';
import { FeedbackActions, FeedbackDialog, Provenance, type FeedbackTarget } from './Feedback';
import {
  compareReview,
  reviewInput,
  updateTurns,
  type Feedback,
  type Finding,
  type Question,
  type Turn,
} from './model';
import { search, SearchFailure, type Progress, type SearchStatus } from './stream';

type SourceTarget = { id: number; location?: Locator; match?: string; revision?: number };
function SourceDialog({ id, location, match, revision, close }: SourceTarget & { close: () => void }) {
  const dialog = useDialog();
  const [note, setNote] = useState<Note>();
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]);
    read<Note>(endpoint + '/' + id, signal)
      .then(setNote)
      .catch(() => {
        if (!controller.signal.aborted) setMissing(true);
      });
    return () => controller.abort();
  }, [id]);

  const link = urlOf(note?.content.trim() ?? '');
  return (
    <dialog id="source-dialog" aria-labelledby="source-title" ref={dialog} onClose={close}>
      <h2 id="source-title">{note ? photoTitle(note) : text(missing ? 'sourceMissing' : 'loading')}</h2>
      <p>
        {link ? (
          <a href={link.href} target="_blank" rel="noopener noreferrer nofollow" className="media-link">
            {link.href}
          </a>
        ) : (
          note?.content
        )}
      </p>
      {note && revision != null && note.revision !== revision && (
        <p role="status">
          {language === 'zh'
            ? '此笔记已更新，以下为最新版本。'
            : 'This note has changed. Showing the latest version.'}
        </p>
      )}
      <div id="source-image">
        {note && (
          <Photo note={note} location={note.revision === revision ? location : undefined} match={match} />
        )}
      </div>
      <form method="dialog">
        <button>{text('closeSource')}</button>
      </form>
    </dialog>
  );
}

type OpenNote = (id: number, location?: Locator, match?: string, revision?: number) => void;

function Citation({ turn, finding, openNote }: { turn: Turn; finding: Finding; openNote: OpenNote }) {
  const { source } = finding;
  const { correction, captions } = turn.answer;
  const caption = source.origin ? undefined : captions?.[source.id];
  const title = caption && source.title === caption.title ? photoTitle(caption) : source.title;
  let quote = source.quote;
  if (caption && quote === caption.photoDescription) quote = photoDescription(caption);
  else if (quote === source.title) quote = title;
  const answerText =
    caption && finding.text === caption.title ? photoTitle(caption, turn.language) : finding.text;
  const duplicate = correction && (answerText === quote || answerText === correction.answer);
  return (
    <section>
      {!duplicate && <p>{answerText}</p>}
      <button
        type="button"
        className="answer-source"
        onClick={() =>
          openNote(source.id, source.origin, source.quote, turn.answer.sourceVersions?.[source.id])
        }
      >
        <strong>{title}</strong>
        <span className="source-action">{text('openSource')} ↗</span>
        <small>{quote}</small>
        {source.origin && (
          <span className="source-locator">
            {source.origin.name} · {referenceLabel(source.origin, language === 'zh')}
          </span>
        )}
      </button>
    </section>
  );
}

interface AnswerCardProps {
  busy: boolean;
  review: (turn: Turn) => void;
  turn: Turn;
  progress?: Progress;
  openNote: OpenNote;
  update: (record: Feedback, deleted?: boolean) => void;
  openFeedback: (target: FeedbackTarget) => void;
}

function AnswerCard({ turn, progress, openNote, update, openFeedback, busy, review }: AnswerCardProps) {
  const { status, findings } = turn.answer;
  const visible =
    progress?.passage && !findings.length
      ? [{ text: text('checkingPassage'), source: progress.passage }]
      : findings;
  if (progress && !visible.length && !progress.draft) return null;
  return (
    <article>
      <h2>{turn.question}</h2>
      {turn.review && (
        <p className="feedback-hint">
          {turn.review.added || turn.review.absent
            ? text('reviewResult')
                .replace('{added}', String(turn.review.added))
                .replace('{absent}', String(turn.review.absent))
            : text('reviewSame')}
        </p>
      )}
      <Provenance turn={turn} />
      {status !== 'answered' && status !== 'indexing' && <p>{text(status)}</p>}
      {visible.map((finding, i) => (
        <Citation key={finding.source.id + ':' + i} turn={turn} finding={finding} openNote={openNote} />
      ))}
      {progress?.draft && <p>{progress.draft}</p>}
      {!progress && (
        <FeedbackActions
          turn={turn}
          busy={busy}
          review={review}
          update={update}
          openFeedback={openFeedback}
        />
      )}
    </article>
  );
}

interface AssistantProps {
  answerLanguage: string;
  onLanguageChange: (value: string) => void;
}

interface Pending {
  key: number;
  input: Question;
  progress: Progress;
}

export function Assistant({ answerLanguage, onLanguageChange }: AssistantProps) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [source, showSource] = useState<SourceTarget>();
  const setSourceId: OpenNote = (id, location, match, revision) =>
    showSource({ id, location, match, revision });
  const [feedback, setFeedback] = useState<FeedbackTarget>();
  const [status, setStatus] = useState<SearchStatus>('');
  const [pending, setPending] = useState<Pending>();
  const active = useRef<AbortController | null>(null);
  const serial = useRef(0);
  const field = useRef<HTMLTextAreaElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const stop = useRef<HTMLButtonElement>(null);
  const nextFocus = useRef<HTMLElement | null>(null);
  const busy = !!pending;

  useEffect(() => () => active.current?.abort(), []);
  useLayoutEffect(() => {
    nextFocus.current?.focus({ preventScroll: true });
    nextFocus.current = null;
  }, [busy]);

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = field.current!.value.trim();
    if (!question || active.current) return;
    const input: Question = {
      question,
      language:
        answerLanguage === 'auto'
          ? /\p{Script=Han}/u.test(question)
            ? 'zh'
            : 'en'
          : answerLanguage === 'zh'
            ? 'zh'
            : 'en',
      scanAll: new FormData(event.currentTarget).has('scanAll'),
    };
    return run(input);
  }

  async function run(input: Question, original?: Turn) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    const key = ++serial.current;
    if (document.activeElement === submit.current) nextFocus.current = stop.current;
    setStatus(original ? 'reviewing' : 'thinking');
    setPending({ key, input, progress: { findings: [] } });

    let finalStatus: SearchStatus = '';
    try {
      const answer = await search(
        input,
        csrfToken,
        controller,
        (progress) => setPending({ key, input, progress }),
        () => setStatus('indexing'),
      );
      setTurns((previous) =>
        [
          { key, ...input, answer, review: original && compareReview(original.answer, answer) },
          ...previous,
        ].slice(0, 10),
      );
      // Leave any new draft typed while the previous question was running intact.
      if (!original && field.current?.value.trim() === input.question) field.current.value = '';
    } catch (error) {
      const cause = controller.signal.reason ?? error;
      finalStatus =
        cause instanceof SearchFailure
          ? cause.status
          : controller.signal.aborted
            ? 'searchStopped'
            : 'aiUnavailable';
    } finally {
      active.current = null;
      if (document.activeElement === stop.current)
        nextFocus.current = finalStatus ? field.current : submit.current;
      setStatus(finalStatus);
      setPending(undefined);
    }
  }

  function clear() {
    setTurns([]);
    setStatus('');
    field.current?.focus();
  }

  function update(record: Feedback, deleted = false) {
    setTurns((previous) => updateTurns(previous, record, deleted));
  }

  const reviewed = pending?.input.scanAll && pending.progress.reviewed;
  const actions = {
    update,
    busy,
    review: (turn: Turn) => run(reviewInput(turn), turn),
    openNote: setSourceId,
    openFeedback: setFeedback,
  };
  return (
    <FeedbackLanguage.Provider value={language}>
      <div className="ask-intro">
        <div className="memory-mark" aria-hidden="true" />
        <h1>{text('askHeading')}</h1>
        <p>{text('askIntro')}</p>
      </div>
      <form id="ask-form" onSubmit={ask} aria-busy={busy}>
        <label htmlFor="ask-question" className="sr-only">
          {text('askLabel')}
        </label>
        <textarea
          id="ask-question"
          name="question"
          ref={field}
          required
          maxLength={500}
          rows={2}
          placeholder={text('askHint')}
        />
        <div className="actions">
          <label className="reply-choice">
            <span className="sr-only">{text('answerLanguage')}</span>
            <svg
              className="icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <ellipse cx="12" cy="12" rx="4" ry="9" />
              <path d="M3 12h18" />
            </svg>
            <select
              id="answer-language"
              value={answerLanguage}
              onChange={(event) => onLanguageChange(event.currentTarget.value)}
            >
              <option value="auto">{text('autoLanguage')}</option>
              <option value="en">English</option>
              <option value="zh">简体中文</option>
            </select>
          </label>
          <label className="scan-choice">
            <input type="checkbox" name="scanAll" /> <span>{text('scanAll')}</span>
          </label>
          <button ref={submit} type="submit" className="primary" disabled={busy} hidden={busy}>
            <span>{text('askSubmit')}</span>
            <span aria-hidden="true">↑</span>
          </button>
          <button
            ref={stop}
            type="button"
            id="stop-search"
            className="primary"
            hidden={!busy}
            onClick={() => active.current?.abort()}
          >
            <span>{text('stopSearch')}</span>
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <rect x="1" y="1" width="10" height="10" rx="2" fill="currentColor" />
            </svg>
          </button>
        </div>
      </form>
      <div id="question-ideas" hidden={busy || turns.length > 0}>
        {['food', 'book', 'trip'].map((key) => (
          <button
            type="button"
            key={key}
            data-example={key + 'Question'}
            onClick={() => {
              field.current!.value = text(key + 'Question');
              field.current!.focus();
            }}
          >
            {text(key + 'Idea')}
          </button>
        ))}
      </div>
      <p id="ask-status" role="status">
        {reviewed ? text('passagesReviewed').replace('{count}', String(reviewed)) : status && text(status)}
      </p>
      <div className="feedback-tools">
        <Action
          id="feedback-history"
          action="history"
          label="history"
          icon="history"
          onClick={() => setFeedback('history')}
        />
        <button id="clear-answers" type="button" hidden={!turns.length} disabled={busy} onClick={clear}>
          {text('clearAnswers')}
        </button>
      </div>
      <div id="ask-history" aria-live="polite">
        {pending && (
          <AnswerCard
            progress={pending.progress}
            turn={{
              key: pending.key,
              ...pending.input,
              answer: { status: 'answered', findings: pending.progress.findings },
            }}
            {...actions}
          />
        )}
        {turns.map((turn) => (
          <AnswerCard key={turn.key} turn={turn} {...actions} />
        ))}
      </div>
      {feedback && (
        <FeedbackDialog
          target={feedback}
          update={update}
          openNote={setSourceId}
          onClose={() => setFeedback(undefined)}
        />
      )}
      {source && <SourceDialog key={source.id} {...source} close={() => showSource(undefined)} />}
    </FeedbackLanguage.Provider>
  );
}
