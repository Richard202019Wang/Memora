import type { Answer, Citation, Finding, Question } from './model';

type StreamEvent =
  | { event: 'draft'; data: string }
  | { event: 'passage'; data: Citation }
  | { event: 'reviewed'; data: number }
  | { event: 'finding'; data: Finding }
  | { event: 'error'; data: number }
  | { event: 'result'; data: Answer };

export interface Progress {
  draft?: string;
  passage?: Citation;
  reviewed?: number;
  findings: Finding[];
}
export type SearchStatus =
  'thinking' | 'indexing' | 'aiBusy' | 'aiUnavailable' | 'indexWait' | 'askTimeout' | 'searchStopped' | '';

export class SearchFailure extends Error {
  readonly status: SearchStatus;

  constructor(status: SearchStatus) {
    super(status);
    this.status = status;
  }
}

function serverFailure(code: number) {
  return new SearchFailure(code === 429 ? 'aiBusy' : 'aiUnavailable');
}

// A chunk can split an event or a multibyte character. Only a final result enters history.
export async function consumeStream(
  body: ReadableStream<Uint8Array>,
  onProgress: (value: Progress) => void,
  onActivity: () => void,
): Promise<Answer> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending: Progress = { findings: [] };
  let buffer = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      onActivity();
      buffer += decoder.decode(chunk.value, { stream: !chunk.done });
      const lines = buffer.split('\n');
      buffer = chunk.done ? '' : lines.pop()!;
      for (const line of lines) {
        if (!line.trim()) continue;
        const message: StreamEvent = JSON.parse(line);
        switch (message.event) {
          case 'error':
            throw serverFailure(message.data);
          case 'result':
            return message.data;
          case 'passage':
            pending = { ...pending, passage: message.data };
            break;
          case 'draft':
            pending = { ...pending, draft: message.data };
            break;
          case 'reviewed':
            pending = { ...pending, reviewed: message.data };
            break;
          case 'finding':
            if (pending.findings.some((f) => f.source.id === message.data.source.id)) continue;
            pending = { ...pending, findings: [...pending.findings, message.data] };
            break;
        }
        onProgress(pending);
      }
      if (chunk.done) throw new SearchFailure('aiUnavailable');
    }
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    // Do not abort the HTTP response after receiving its final result.
    reader.releaseLock();
  }
}

function pause(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, 1000);
    function stop() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', stop, { once: true });
  });
}

// A mobile browser's loopback address is the phone, not the Mac hosting Grafana.
export function traceLink(headers: Headers, hostname: string): string | undefined {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) return;
  if (headers.get('X-Memora-Tracing') !== 'enabled') return;
  const id = headers.get('X-Memora-Trace');
  if (!id || !/^[0-9a-f]{32}$/.test(id) || /^0+$/.test(id)) return;
  return 'http://127.0.0.1:13000/d/memora-trace/memora-trace?var-traceId=' + id;
}

export async function search(
  input: Question,
  token: string,
  controller: AbortController,
  progress: (value: Progress) => void,
  indexing: () => void,
  onTrace: (link?: string) => void,
) {
  const { signal } = controller;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let indexingTimer: ReturnType<typeof setTimeout> | undefined;
  function resetTimeout() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => controller.abort(new SearchFailure('askTimeout')), 180_000);
  }
  try {
    for (;;) {
      resetTimeout();
      onTrace();
      const response = await fetch('/api/v1/assistant/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify(input),
        signal,
      });
      onTrace(traceLink(response.headers, location.hostname));
      if (response.status === 401 || response.status === 403) location.reload();
      if (!response.ok || !response.body) throw serverFailure(response.status);
      const result = await consumeStream(response.body, progress, resetTimeout);
      signal.throwIfAborted();
      if (result.status !== 'indexing') return result;
      // An active stream can keep resetting the idle timer. Bound background indexing separately.
      indexingTimer ??= setTimeout(() => controller.abort(new SearchFailure('indexWait')), 60_000);
      indexing();
      await pause(signal);
      if (location.hash !== '#ask') throw new SearchFailure('');
    }
  } finally {
    clearTimeout(idleTimer);
    clearTimeout(indexingTimer);
  }
}
