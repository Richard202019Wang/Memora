import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import { language, write } from './client';
import { decodeNote } from './files';
import { Icon } from './Organizer';

const strings = {
  en: {
    open: 'Import',
    title: 'Import notes',
    close: 'Close',
    choose: 'Choose text or Markdown files',
    help: 'Select up to 50 UTF-8 files. Each file becomes one note. File names become titles.',
    limits: 'TXT or MD · Up to 10,000 characters each',
    invalid:
      'Choose 1–50 non-empty .txt or .md files in UTF-8. Each title can have up to 120 characters and each note up to 10,000.',
    review: 'Review your files',
    save: 'Start import',
    busy: 'Preparing…',
    pending: 'Importing notes',
    complete: 'Import complete',
    paused: 'Import paused',
    stopped: 'Import stopped',
    saved: '{saved} of {total} notes saved',
    problem: 'Could not confirm progress. Check the connection and retry.',
    retry: 'Retry',
    more: 'Import more',
    resume: 'Resume',
    stop: 'Stop import',
    confirm: 'Discard remaining files?',
    progress: 'You can close this window. Search indexes update in the background.',
    stopping: 'Saved notes stay in your collection. Unfinished files will be discarded.',
    ready: 'You can find saved notes in your collection. Search indexes update in the background.',
    advice: 'Saved notes are safe. Resume to retry the remaining files.',
    cancel: 'Keep import',
    conflict: 'Another import is active.',
    offline: 'Check progress',
    preview: 'Import these files only after checking their names.',
  },
  zh: {
    open: '导入',
    title: '批量导入笔记',
    close: '关闭',
    choose: '选择文本或 Markdown 文件',
    help: '可选择最多 50 个 UTF-8 文件。每个文件将单独保存为一篇笔记，文件名作为标题。',
    limits: 'TXT 或 MD · 每篇最多 10,000 个字符',
    invalid:
      '请选择 1–50 个非空的 UTF-8 编码 .txt 或 .md 文件。每个标题最多 120 个字符，正文最多 10,000 个字符。',
    review: '确认导入文件',
    save: '开始导入',
    busy: '正在准备…',
    pending: '正在导入笔记',
    complete: '导入完成',
    paused: '导入已暂停',
    stopped: '已停止导入',
    saved: '已保存 {saved} / {total} 篇笔记',
    problem: '暂时无法确认进度，请检查网络后重试。',
    retry: '重试',
    more: '继续导入',
    resume: '继续',
    stop: '停止导入',
    confirm: '丢弃剩余文件？',
    progress: '可关闭窗口，搜索索引会在后台更新。',
    stopping: '已保存的笔记会保留，未完成的文件将被丢弃。',
    ready: '已保存的笔记可在灵感板中查看。搜索索引会在后台更新。',
    advice: '已保存的笔记不会丢失，点击继续可重试剩余文件。',
    cancel: '保留任务',
    conflict: '另一个导入任务正在进行。',
    offline: '查看进度',
    preview: '请确认文件名后开始导入。',
  },
};

interface Receipt {
  requestId: string;
  state: 'pending' | 'paused' | 'complete' | 'stopped';
  saved: number;
  total: number;
}
interface Draft {
  requestId: string;
  notes: Array<{ title: string; content: string }>;
}
type Action = 'read' | 'save' | 'stop' | 'resume';
type Issue = 'invalid' | 'problem' | 'conflict';

const endpoint = '/api/v1/imports';
function readReceipt(url: string) {
  return fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
}

async function submit(action: Action, receipt?: Receipt, draft?: Draft) {
  const url = endpoint + '/' + (receipt?.requestId ?? 'latest');
  switch (action) {
    case 'save':
      return write(endpoint, 'POST', draft, 30_000);
    case 'resume':
      return write(url + '/retry', 'POST');
    case 'stop':
      return write(url, 'DELETE');
    case 'read':
      return readReceipt(url);
  }
}

// A retry reuses this ID. Choosing files again starts a new, intentional import.
function requestId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function Batch({ onRefresh }: { onRefresh: () => void }) {
  const t = strings[language];
  const [draft, setDraft] = useState<Draft>();
  const [receipt, setReceipt] = useState<Receipt>();
  const [issue, setIssue] = useState<Issue>();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const version = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const refresh = useRef(onRefresh);
  useEffect(() => {
    refresh.current = onRefresh;
  }, [onRefresh]);

  // Follow the server receipt even after closing the modal. Discard superseded reads.
  async function sync(action: Action = 'read', previous?: Receipt, selection?: Draft) {
    const own = ++version.current;
    clearTimeout(timer.current);
    setBusy(action !== 'read');
    try {
      let response = await submit(action, previous, selection);
      if (own !== version.current) return;
      const conflict = response.status === 409;
      if (conflict) response = await readReceipt(endpoint + '/latest');
      if (response.status === 401) return location.reload();
      if (!response.ok) throw new Error('Import request failed');
      const result: Receipt | undefined = response.status === 204 ? undefined : await response.json();
      if (own !== version.current) return;
      const finished = result?.state === 'complete' || result?.state === 'stopped';
      const current = action === 'read' && !previous && finished ? undefined : result;
      setReceipt(current);
      setDraft(undefined);
      setIssue(conflict ? 'conflict' : undefined);
      if (!current || finished) setConfirming(false);
      if (current?.state === 'pending') {
        timer.current = setTimeout(() => sync('read', current), document.hidden ? 5000 : 1100);
      } else if (current?.saved && (previous?.saved !== current.saved || previous.state !== current.state)) {
        refresh.current();
      }
    } catch {
      if (own === version.current) setIssue('problem');
    } finally {
      if (own === version.current) setBusy(false);
    }
  }

  useEffect(() => {
    void sync();
    return () => {
      ++version.current;
      clearTimeout(timer.current);
    };
  }, []);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (!files.length) return;
    const own = ++version.current;
    setBusy(true);
    setDraft(undefined);
    setIssue(undefined);
    try {
      if (files.length > 50) throw new Error('Too many files');
      const notes = await Promise.all(files.map((file) => decodeNote(file, true)));
      if (own === version.current) setDraft({ requestId: requestId(), notes });
    } catch {
      if (own === version.current) setIssue('invalid');
    } finally {
      if (own === version.current) setBusy(false);
    }
  }

  const stage = receipt?.state;
  const active = stage === 'pending' || stage === 'paused';
  const progress = receipt ? receipt.saved + '/' + receipt.total : '';
  const summary = receipt
    ? t.saved.replace('{saved}', String(receipt.saved)).replace('{total}', String(receipt.total))
    : '';
  const heading = confirming ? t.confirm : stage ? t[stage] : draft ? t.review : t.title;
  const caption = confirming
    ? t.stopping
    : stage === 'pending'
      ? t.progress
      : stage === 'paused'
        ? t.advice
        : receipt
          ? t.ready
          : draft
            ? t.preview
            : t.help;
  const action = busy
    ? t.busy
    : confirming
      ? t.stop
      : issue === 'problem' && !draft
        ? t.offline
        : stage === 'paused'
          ? t.resume
          : receipt
            ? active
              ? ''
              : t.more
            : draft
              ? issue
                ? t.retry
                : t.save
              : '';

  function open() {
    dialog.current!.showModal();
    if (!draft && !busy) void sync('read', receipt);
  }
  function reset() {
    setConfirming(false);
    if (!busy && issue !== 'problem') {
      setDraft(undefined);
      setIssue(undefined);
      if (!active) setReceipt(undefined);
    }
  }
  function next() {
    if (busy) return;
    if (confirming) return sync('stop', receipt);
    if (draft) return sync('save', undefined, draft);
    if (issue === 'problem') return sync('read', receipt);
    if (stage === 'paused') return sync('resume', receipt);
    reset();
  }

  return (
    <div className="batch-tools">
      <button
        type="button"
        id="batch-open"
        className={active ? 'in-progress' : ''}
        aria-label={active ? t[stage] + ' ' + progress : t.open}
        onClick={open}
      >
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 16V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" />
        </svg>
        <span>{active ? progress : t.open}</span>
      </button>
      {createPortal(
        <dialog id="batch-dialog" ref={dialog} aria-labelledby="batch-title" onClose={reset}>
          <div className="reader-top">
            <h2 id="batch-title">{heading}</h2>
            <button
              type="button"
              id="batch-close"
              aria-label={t.close}
              onClick={() => dialog.current?.close()}
            >
              ×
            </button>
          </div>
          <p id="batch-caption">{caption}</p>
          <button
            type="button"
            id="batch-choose"
            hidden={!!receipt}
            disabled={busy}
            onClick={() => picker.current?.click()}
          >
            <span>{t.choose}</span>
            <small>{t.limits}</small>
          </button>
          {!receipt && !draft && !busy && (
            <a href="#connections" className="connections-link" onClick={() => dialog.current?.close()}>
              <Icon name="link" />
              {language === 'zh' ? '从关联账号导入收藏' : 'Import from a connected account'}
              <Icon name="open" />
            </a>
          )}
          <input
            type="file"
            ref={picker}
            hidden
            multiple
            accept=".txt,.md,text/plain,text/markdown"
            onChange={choose}
          />
          <ol id="batch-list" tabIndex={0} hidden={!draft}>
            {draft?.notes.map((note, i) => (
              <li key={i}>{note.title}</li>
            ))}
          </ol>
          <p role="status" id="batch-summary">
            {summary}
          </p>
          <progress
            id="batch-progress"
            hidden={!receipt}
            max={receipt?.total}
            value={receipt?.saved}
            aria-label={summary}
          />
          <p role="alert" id="batch-alert">
            {issue && t[issue]}
          </p>
          <div className="actions">
            <button
              type="button"
              id="batch-back"
              disabled={busy}
              onClick={() => (active ? setConfirming(!confirming) : dialog.current?.close())}
            >
              {confirming ? t.cancel : active ? t.stop : t.close}
            </button>
            <button
              type="button"
              id="batch-next"
              className={confirming ? 'primary destructive' : 'primary'}
              hidden={!action}
              disabled={busy}
              onClick={next}
            >
              {action}
            </button>
          </div>
        </dialog>,
        document.body,
      )}
    </div>
  );
}
