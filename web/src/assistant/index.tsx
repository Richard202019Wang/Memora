import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { csrfToken, language, photoDescription, photoTitle, text } from '../client';
import { SourceReader, type Target } from './SourceReader';
import { Glyph, label } from '../ReaderControls';
import { filePath, referenceLabel } from '../attachments';
import type { Locator } from '../types';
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

type OpenNote = (id: number, location?: Locator, match?: string, revision?: number, key?: string) => void;
const wide = () => window.matchMedia('(min-width: 901px)');
function target(turn: Turn, f: Finding, i: number): Target {
  const { id, origin, quote } = f.source;
  return {
    id,
    location: origin,
    match: quote,
    revision: turn.answer.sourceVersions?.[id],
    selection: turn.key + '-' + i,
  };
}
function describe(turn: Turn, finding: Finding) {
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
  return { title, quote, answerText: duplicate ? '' : answerText };
}
function Citation({
  turn,
  finding,
  index,
  openNote,
  selected,
}: {
  turn: Turn;
  finding: Finding;
  index: number;
  openNote: OpenNote;
  selected?: string;
}) {
  const { title, quote } = describe(turn, finding);
  const { id, location, match, revision, selection: key } = target(turn, finding, index);
  return (
    <button
      type="button"
      className="answer-source"
      aria-pressed={key === selected}
      onClick={() => openNote(id, location, match, revision, key)}
    >
      {location?.kind === 'image' ? (
        <img alt="" loading="lazy" src={filePath(id, location.attachmentId) + '/thumbnail'} />
      ) : (
        <span className={'file-face ' + (location?.kind || 'note')}>
          <Glyph name={location?.kind === 'audio' ? 'voice' : location?.kind === 'web' ? 'web' : 'note'} />
        </span>
      )}
      <span className="source-name">
        <strong>{title}</strong>
        {location ? (
          <span className="source-locator">
            {location.name} · {referenceLabel(location, language === 'zh')}
          </span>
        ) : (
          <small>{quote}</small>
        )}
      </span>
      <span className="source-number">{index + 1}</span>
    </button>
  );
}
interface AnswerCardProps {
  selected?: string;
  busy: boolean;
  review: (turn: Turn) => void;
  turn: Turn;
  progress?: Progress;
  openNote: OpenNote;
  update: (record: Feedback, deleted?: boolean) => void;
  openFeedback: (target: FeedbackTarget) => void;
}

function AnswerCard({
  selected,
  turn,
  progress,
  openNote,
  update,
  openFeedback,
  busy,
  review,
}: AnswerCardProps) {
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
      <div className="author">
        <span className="sun-face" aria-hidden="true" />
        Memora
      </div>
      <Provenance turn={turn} />
      {status !== 'answered' && status !== 'indexing' && <p>{text(status)}</p>}
      {visible.map((f, i) => {
        const { answerText } = describe(turn, f);
        if (!answerText) return null;
        return (
          <p className="answer-text" key={i}>
            {answerText}
            {visible.length > 1 && <sup>{i + 1}</sup>}
          </p>
        );
      })}
      {visible.length > 0 && (
        <section className="evidence">
          <h3>
            {label('Sources', '来源')} <span>{visible.length}</span>
          </h3>
          {visible.map((f, i) => (
            <Citation key={i} turn={turn} finding={f} index={i} selected={selected} openNote={openNote} />
          ))}
        </section>
      )}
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
  const [source, showSource] = useState<Target>();
  const [desktop, setDesktop] = useState(() => wide().matches);
  const [options, showOptions] = useState(false);
  useEffect(() => {
    const media = wide();
    function change() {
      setDesktop(media.matches);
      showSource(undefined);
    }
    function leave() {
      if (window.location.hash !== '#ask') showSource(undefined);
    }
    media.addEventListener('change', change);
    window.addEventListener('hashchange', leave);
    return () => {
      media.removeEventListener('change', change);
      window.removeEventListener('hashchange', leave);
    };
  }, []);
  const setSourceId: OpenNote = (id, location, match, revision, key) =>
    showSource({ id, location, match, revision, selection: key });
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
    showSource(undefined);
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
      const completed = {
        key,
        ...input,
        answer,
        review: original && compareReview(original.answer, answer),
      };
      if (window.location.hash === '#ask') {
        if (wide().matches && answer.findings.length) showSource(target(completed, answer.findings[0], 0));
        window.scrollTo(0, 0);
      }
      setTurns((previous) => [completed, ...previous].slice(0, 10));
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
    showSource(undefined);
    showOptions(false);
    setTurns([]);
    setStatus('');
    field.current?.focus();
  }

  function update(record: Feedback, deleted = false) {
    setTurns((previous) => updateTurns(previous, record, deleted));
  }

  const reviewed = pending?.input.scanAll && pending.progress.reviewed;
  const actions = {
    selected: source?.selection,
    update,
    busy,
    review: (turn: Turn) => run(reviewInput(turn), turn),
    openNote: setSourceId,
    openFeedback: setFeedback,
  };
  return (
    <FeedbackLanguage.Provider value={language}>
      <div className={'reading-layout' + (desktop && source?.selection ? ' split' : '')}>
        <div className={'conversation' + (turns.length ? ' answered' : '')}>
          <div className="ask-intro">
            <div className="memory-mark" aria-hidden="true" />
            <h1>{text('askHeading')}</h1>
            <p>{text('askIntro')}</p>
          </div>
          <form id="ask-form" onSubmit={ask} aria-busy={busy}>
            <label htmlFor="ask-question" className="sr-only">
              {text('askLabel')}
            </label>
            {turns.length > 0 && (
              <button
                className="ask-options"
                type="button"
                aria-expanded={options}
                aria-label={label('Answer options', '回答选项')}
                onClick={() => showOptions(!options)}
              >
                <Glyph name="options" />
              </button>
            )}
            <textarea
              id="ask-question"
              name="question"
              ref={field}
              required
              maxLength={500}
              rows={turns.length ? 1 : 2}
              placeholder={
                turns.length ? label('Ask about your notes…', '想在笔记里找什么？') : text('askHint')
              }
            />
            <div className="actions" data-expanded={options}>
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
            {reviewed
              ? text('passagesReviewed').replace('{count}', String(reviewed))
              : status && text(status)}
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
        </div>
        {source && (
          <SourceReader
            key={JSON.stringify([source.id, source.selection, source.location])}
            {...source}
            inline={desktop && !!source.selection}
            close={() => showSource(undefined)}
          />
        )}
      </div>
      {feedback && (
        <FeedbackDialog
          target={feedback}
          update={update}
          openNote={setSourceId}
          onClose={() => setFeedback(undefined)}
        />
      )}
    </FeedbackLanguage.Provider>
  );
}
