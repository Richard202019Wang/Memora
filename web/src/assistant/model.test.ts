import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  correctionPayload,
  matchedCorrection,
  recordForTurn,
  updateTurns,
  type Feedback,
  type Turn,
} from './model.ts';
import { consumeStream, traceLink, type Progress } from './stream.ts';

const feedback: Feedback = {
  id: 81,
  kind: 'correction',
  updatedAt: '2026-08-01',
  question: 'Where is the key?',
  revision: 4,
  sources: [{ id: 1, title: 'Key', revision: 2 }],
  rejected: [{ id: 2, title: 'Key', revision: 7 }],
};
const findings = [1, 2, 3].map((id) => ({ text: '钥匙', source: { id, title: 'Key', quote: '门口' } }));
const turn: Turn = {
  key: 1,
  question: '钥匙放哪了？',
  language: 'zh',
  scanAll: false,
  answer: {
    status: 'answered',
    findings,
    correction: { id: 81, question: feedback.question, answer: 'At the door' },
    sourceVersions: { 1: 2, 2: 7, 3: 0 },
  },
};

test('paraphrase edits retain the original question, rejection and version of each cited note', () => {
  const editor = recordForTurn(turn, [feedback]);
  const payload = correctionPayload(editor, editor.sources, editor.rejected, ' 门口 ', '', false);
  assert.deepEqual(payload, {
    question: feedback.question,
    revision: 4,
    kind: 'correction',
    answer: '门口',
    reason: '',
    sourceIds: [1, 3],
    rejectedIds: [2],
    sourceVersions: { 1: 2, 2: 7, 3: 0 },
  });
  assert.deepEqual(recordForTurn(turn, [{ ...feedback, stale: true }]).sources, feedback.sources);
});

test('dismissing a match does not overwrite the original correction', () => {
  const dismissal: Feedback = { ...feedback, id: 82, kind: 'incorrect', question: turn.question };
  const [updated] = updateTurns([turn], dismissal);
  assert.equal(matchedCorrection(updated), undefined);
  assert.equal(recordForTurn(updated, [feedback, dismissal]).id, dismissal.id);
  assert.equal(matchedCorrection(turn)?.id, feedback.id);
  const [deleted] = updateTurns([turn], feedback, true);
  assert.equal(deleted.correctionNotice, 'removed');
  assert.equal(matchedCorrection(deleted), undefined);
});

test('flagging ignores unsaved edits and rejects the original citations', () => {
  const payload = correctionPayload(feedback, feedback.rejected, [], 'Draft', ' Context ', true);
  assert.deepEqual(payload, {
    question: feedback.question,
    revision: 4,
    kind: 'incorrect',
    answer: '',
    reason: 'Context',
    sourceIds: [],
    rejectedIds: [1],
    sourceVersions: { 1: 2 },
  });
});

function stream(chunks: unknown[]) {
  const bytes = new TextEncoder().encode(chunks.map((chunk) => JSON.stringify(chunk)).join('\n'));
  return new ReadableStream<Uint8Array>({
    start(controller) {
      // Intentionally split every multi-byte character.
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
}

test('a split Chinese stream deduplicates provisional findings and preserves the complete result', async () => {
  const events = [
    { event: 'reviewed', data: 3 },
    { event: 'passage', data: findings[0].source },
    { event: 'draft', data: '门口' },
    { event: 'finding', data: findings[0] },
    { event: 'finding', data: findings[0] },
    { event: 'result', data: turn.answer },
  ];
  const partial: Progress[] = [];
  const result = await consumeStream(
    stream(events),
    (event) => partial.push(event),
    () => {},
  );
  assert.equal(partial.length, 4);
  assert.deepEqual(partial.at(-1), {
    reviewed: 3,
    passage: findings[0].source,
    draft: '门口',
    findings: [findings[0]],
  });
  assert.deepEqual(result, turn.answer);
});

test('an incomplete stream or a throttled request cannot become an answer', async () => {
  await assert.rejects(
    consumeStream(
      stream([{ event: 'draft', data: 'Incomplete' }]),
      () => {},
      () => {},
    ),
    /aiUnavailable/,
  );
  await assert.rejects(
    consumeStream(
      stream([{ event: 'error', data: 429 }]),
      () => {},
      () => {},
    ),
    /aiBusy/,
  );
});

test('trace links require an enabled server, a loopback browser and a valid trace ID', () => {
  const id = 'a3'.repeat(16);
  const headers = new Headers({ 'X-Memora-Trace': id });
  assert.equal(traceLink(headers, 'localhost'), undefined);
  headers.set('X-Memora-Tracing', 'enabled');
  assert.equal(traceLink(headers, '192.168.0.1'), undefined);
  assert.equal(traceLink(headers, 'localhost.example.org'), undefined);
  assert.equal(traceLink(headers, '127.0.0.1'),
    'http://127.0.0.1:13000/d/memora-trace/memora-trace?var-traceId=' + id);
  for (const invalid of ['0'.repeat(32), 'uuid', id + '&var-extra=1']) {
    headers.set('X-Memora-Trace', invalid);
    assert.equal(traceLink(headers, 'localhost'), undefined);
  }
});
