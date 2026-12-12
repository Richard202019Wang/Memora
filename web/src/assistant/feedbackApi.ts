import { write } from '../client';
import type { Feedback, Source } from './model';
import type { messages } from './messages';

const url = '/api/v1/assistant/feedback';
export type Label = keyof typeof messages.en;

async function read<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  });
  if (response.status === 401 || response.status === 403) location.reload();
  if (!response.ok) throw new Error('Read failed');
  return response.json();
}

export const listFeedback = (signal: AbortSignal) => read<Feedback[]>(url, signal);
export const findNotes = (query: string, signal: AbortSignal) =>
  read<Source[]>(url + '/notes?q=' + encodeURIComponent(query.trim()), signal);

function check(response: Response) {
  if (!response.ok) {
    const messages: Record<number, Label> = { 400: 'invalid', 404: 'missing', 409: 'conflict', 429: 'later' };
    throw new Error(messages[response.status] ?? 'problem');
  }
}

export function failure(error: unknown): Label {
  return error instanceof Error && ['invalid', 'missing', 'conflict', 'later'].includes(error.message)
    ? (error.message as Label)
    : 'problem';
}

export async function saveFeedback(
  payload: { kind: string; question: string },
  id?: number,
): Promise<Feedback> {
  const response = await write(
    id ? url + '/' + id : url,
    id ? 'PUT' : 'POST',
    payload,
    payload.kind === 'correction' ? 180_000 : 10_000,
  );
  check(response);
  return response.json();
}

export async function deleteFeedback(record: Feedback) {
  check(await write(url + '/' + record.id + '?revision=' + record.revision, 'DELETE'));
}
