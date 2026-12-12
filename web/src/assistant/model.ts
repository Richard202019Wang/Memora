import type { Language, Note } from '../types';

export interface Question {
  question: string;
  language: Language;
  scanAll: boolean;
}
export type Citation = { id: number; title: string; quote: string };
export type Finding = { text: string; source: Citation };
export type Caption = Pick<
  Note,
  'title' | 'photoDescription' | 'alternateLanguage' | 'alternateTitle' | 'alternateDescription'
>;
export type Source = { id: number; title: string; revision?: number; excerpt?: string };
export type Kind = 'correction' | 'helpful' | 'incorrect';
export interface EditorRecord {
  id?: number;
  kind?: Kind;
  question: string;
  answer?: string;
  reason?: string;
  sources: Source[];
  rejected: Source[];
  revision?: number;
  stale?: boolean;
}
export interface Feedback extends EditorRecord {
  id: number;
  kind: Kind;
  revision: number;
  updatedAt: string;
}
export interface Answer {
  status: 'answered' | 'insufficient' | 'indexing' | 'photoPending' | 'multipleNames' | 'needSubject';
  findings: Finding[];
  captions?: Record<number, Caption>;
  correction?: { id: number; question: string; answer: string };
  sourceVersions?: Record<number, number>;
}
export interface Turn extends Question {
  key: number;
  answer: Answer;
  trace?: string;
  feedback?: Feedback;
  feedbackNotice?: 'saved' | 'deleted' | 'voted';
  correctionNotice?: 'removed' | 'revised';
}

export function matchedCorrection(turn: Turn) {
  const match = turn.answer.correction;
  // A dismissed paraphrase leaves the original feedback intact.
  if (turn.correctionNotice === 'removed' || (turn.feedback && match?.question !== turn.question)) return;
  return match;
}

export function updateTurns(turns: Turn[], record: Feedback, deleted = false) {
  return turns.map((turn): Turn => {
    const updated = { ...turn };
    if (turn.answer.correction?.id === record.id) updated.correctionNotice = deleted ? 'removed' : 'revised';
    if (turn.question === record.question || turn.feedback?.id === record.id) {
      updated.feedback = deleted ? undefined : record;
      updated.feedbackNotice = deleted ? 'deleted' : record.kind === 'correction' ? 'saved' : 'voted';
    }
    return updated;
  });
}

export function citedSources({ findings, sourceVersions }: Answer): Source[] {
  const sources = new Map<number, Source>();
  for (const { source } of findings) {
    sources.set(source.id, {
      id: source.id,
      title: source.title,
      excerpt: source.quote,
      revision: sourceVersions?.[source.id],
    });
  }
  return Array.from(sources.values());
}

export function recordForTurn(turn: Turn, records: Feedback[]): EditorRecord {
  const active = matchedCorrection(turn);
  const previous = records.find((row) => (active ? row.id === active.id : row.question === turn.question));
  const sources = citedSources(turn.answer);
  if (previous?.kind !== 'correction') {
    return {
      question: turn.question,
      sources,
      rejected: [],
      id: previous?.id,
      kind: previous?.kind,
      revision: previous?.revision,
    };
  }
  if (!active || previous.stale || turn.correctionNotice) return previous;
  // A new finding can support a paraphrase. Never silently restore a previously excluded note.
  const known = new Set([...previous.sources, ...previous.rejected].map((note) => note.id));
  return { ...previous, sources: [...previous.sources, ...sources.filter((note) => !known.has(note.id))] };
}

export function sourceVersions(notes: Source[]) {
  if (!notes.every((note) => Number.isInteger(note.revision))) return undefined;
  return Object.fromEntries(notes.map((note) => [note.id, note.revision]));
}

export function correctionPayload(
  record: EditorRecord,
  sources: Source[],
  excluded: Source[],
  answer: string,
  reason: string,
  flag: boolean,
) {
  const accepted = flag ? [] : sources;
  const rejected = flag ? record.sources : excluded;
  return {
    question: record.question,
    revision: record.revision,
    kind: flag ? 'incorrect' : 'correction',
    answer: flag ? '' : answer.trim(),
    reason: reason.trim(),
    sourceIds: accepted.map((n) => n.id),
    rejectedIds: rejected.map((n) => n.id),
    sourceVersions: sourceVersions([...accepted, ...rejected]),
  };
}
