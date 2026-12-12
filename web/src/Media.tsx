import { useEffect, useRef, useState } from 'react';
import { language, read, csrfToken } from './client';
import { urlOf } from './files';
import { useDialog } from './hooks';
const words = {
  en: {
    text: 'Text',
    textHelp: 'Import text or Markdown',
    link: 'Link',
    pdf: 'PDF',
    voice: 'Voice',
    linkTitle: 'Save a link',
    pdfTitle: 'Read a PDF',
    voiceTitle: 'Voice note',
    linkHelp: 'Enter an http or https address. Memora saves the URL without visiting the page.',
    pdfHelp:
      'Choose a PDF with selectable text. Your Mac extracts up to 30 pages and 10,000 characters. Only the text is saved.',
    voiceHelp:
      'Record or choose up to 90 seconds of audio. Your Mac transcribes it locally. Only the transcript is saved.',
    unavailable:
      'This importer needs local tools on your Mac. Run scripts/media-setup.sh, then reopen this panel.',
    noMic: 'Microphone unavailable. Check permission or choose a recording instead.',
    invalidLink: 'Enter an http or https link without a username or password.',
    invalidPdf: 'Choose an unlocked PDF with selectable text. For scans, attach a screenshot instead.',
    invalidVoice: 'Try a recording with clear speech in a format your browser plays.',
    limitPdf: 'Choose a PDF up to 10 MB, 30 pages and 10,000 characters.',
    limitVoice: 'Choose audio up to 10 MB and 90 seconds.',
    busy: 'Another import is in progress. Try again in a moment.',
    problem: 'Could not reach the importer. Check the connection and try again.',
    record: 'Record',
    stop: 'Stop',
    audio: 'Choose audio',
    file: 'Choose PDF',
    cancel: 'Cancel',
    working: 'Preparing a preview…',
    transcribe: 'Transcribe',
    add: 'Use link',
    address: 'Web address',
  },
  zh: {
    text: '文本',
    textHelp: '导入文本或 Markdown',
    link: '链接',
    pdf: 'PDF',
    voice: '语音',
    linkTitle: '收藏链接',
    pdfTitle: '读取 PDF',
    voiceTitle: '语音笔记',
    linkHelp: '输入 http 或 https 网址。Memora 只保存链接，不会访问网页。',
    pdfHelp: '请选择可复制文字的 PDF。Mac 会在本地提取内容，最多 30 页、10,000 个字符。只保存提取的文字。',
    voiceHelp: '录音或选择最长 90 秒的音频。Mac 会在本地转写，只保存文字。',
    unavailable: '请先在 Mac 上运行 scripts/media-setup.sh 安装本地工具，然后重新打开此窗口。',
    noMic: '麦克风不可用。请检查权限或选择已有录音。',
    invalidLink: '请输入不含用户名和密码的 http 或 https 网址。',
    invalidPdf: '请选择未加密且可复制文字的 PDF。扫描件可截屏后作为图片上传。',
    invalidVoice: '请选择浏览器可播放且语音清晰的录音。',
    limitPdf: 'PDF 最多 10 MB、30 页、10,000 个字符。',
    limitVoice: '音频最多 10 MB，最长 90 秒。',
    busy: '另一份文件正在处理，请稍后再试。',
    problem: '无法连接导入服务，请检查网络后重试。',
    record: '开始录音',
    stop: '结束录音',
    audio: '选择音频',
    file: '选择 PDF',
    cancel: '取消',
    working: '正在生成预览…',
    transcribe: '转写',
    add: '使用链接',
    address: '网址',
  },
};
const paths = {
  link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
  pdf: 'M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h6',
  voice: 'M9 5a3 3 0 1 1 6 0v7a3 3 0 1 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v4',
};
// Decode only on the device. The server receives canonical mono PCM without the original file name or metadata.
async function wave(blob: Blob) {
  const context = new OfflineAudioContext(1, 16000, 16000);
  const a = await context.decodeAudioData(await blob.arrayBuffer());
  if (!a.length || a.duration > 90 || a.sampleRate !== 16000) throw new RangeError();
  const size = a.length * 2;
  const view = new DataView(new ArrayBuffer(44 + size));
  const label = (offset: number, tag: string) =>
    [...tag].forEach((v, i) => view.setUint8(offset + i, v.charCodeAt(0)));
  label(0, 'RIFF');
  view.setUint32(4, 36 + size, true);
  label(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  label(36, 'data');
  view.setUint32(40, size, true);
  const channels = Array.from({ length: a.numberOfChannels }, (_, i) => a.getChannelData(i));
  for (let i = 0; i < a.length; i++) {
    let value = 0;
    for (const channel of channels) value += channel[i];
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, value / channels.length)) * 32767, true);
  }
  return new Blob([view], { type: 'audio/wav' });
}

export type Kind = keyof typeof paths;
export function ImportBar({
  choose,
  decode,
  disabled,
}: {
  choose: (kind: Kind) => void;
  decode: (f: File) => void;
  disabled: boolean;
}) {
  const t = words[language];
  return (
    <div className="media-bar">
      <label className="import-control" title={t.textHelp}>
        <svg
          className="icon"
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <path d="M4 3h10l5 5v13H4zM14 3v5h5M11.5 10v8M8 14l3.5 4 3.5-4" />
        </svg>
        <span>{t.text}</span>
        <input
          type="file"
          disabled={disabled}
          id="import-text"
          aria-label={t.textHelp}
          accept=".md,.txt,text/plain,text/markdown"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) decode(file);
          }}
        />
      </label>
      {(Object.keys(paths) as Kind[]).map((kind) => (
        <button
          disabled={disabled}
          key={kind}
          type="button"
          id={'import-' + kind}
          onClick={() => choose(kind)}
        >
          <svg
            className="icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d={paths[kind]} />
          </svg>
          <span>{t[kind]}</span>
        </button>
      ))}
    </div>
  );
}

const maxBytes = 10 * 1024 * 1024;
export function MediaPanel({
  kind,
  close,
  fill,
}: {
  kind: Kind;
  close: () => void;
  fill: (title: string, body: string) => void;
}) {
  const t = words[language],
    voice = kind === 'voice',
    link = kind === 'link';
  const dialog = useDialog(),
    picker = useRef<HTMLInputElement>(null),
    audio = useRef<HTMLAudioElement>(null);
  const [url, setUrl] = useState('');
  const [available, ready] = useState(link);
  const [busy, wait] = useState(false);
  const [source, setSource] = useState<Blob>();
  const [preview, setPreview] = useState('');
  const [error, report] = useState('');
  const [seconds, tick] = useState(0);
  const control = useRef(new AbortController());
  const recorder = useRef<MediaRecorder | null>(null);
  const interval = useRef<number>(0);
  const limit = voice ? t.limitVoice : t.limitPdf,
    invalid = voice ? t.invalidVoice : t.invalidPdf;
  function stop() {
    clearInterval(interval.current);
    const rec = recorder.current;
    if (rec?.state === 'recording') rec.stop();
    rec?.stream.getTracks().forEach((track) => track.stop());
  }
  useEffect(() => {
    const controller = (control.current = new AbortController());
    if (!link)
      read<Record<string, boolean>>(
        '/api/v1/media',
        AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
      )
        .then((v) => (v[kind] ? ready(true) : report(t.unavailable)))
        .catch(() => report(t.problem));
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      controller.abort();
      stop();
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);
  useEffect(() => {
    if (!source) {
      setPreview('');
      return;
    }
    const src = URL.createObjectURL(source);
    setPreview(src);
    return () => URL.revokeObjectURL(src);
  }, [source]);
  async function record() {
    if (seconds) {
      stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return report(t.noMic);
    audio.current?.pause();
    report('');
    wait(true);
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (control.current.signal.aborted || document.hidden) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const rec = (recorder.current = new MediaRecorder(stream));
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = () => {
        stop();
        tick(0);
        if (control.current.signal.aborted) return;
        const blob = new Blob(chunks, { type: rec.mimeType });
        if (!blob.size || blob.size > maxBytes) report(invalid);
        else setSource(blob);
      };
      rec.onerror = () => {
        rec.onstop = null;
        stop();
        tick(0);
        report(t.noMic);
      };
      rec.start();
      setSource(undefined);
      tick(90);
      // Leave headroom for the last audio frame and the recorder stop event.
      const end = Date.now() + 89000;
      interval.current = window.setInterval(() => {
        const remaining = Math.ceil((end - Date.now()) / 1000);
        if (remaining <= 0) stop();
        else tick(remaining);
      }, 500);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      report(t.noMic);
    } finally {
      wait(false);
    }
  }
  async function convert(file: Blob) {
    wait(true);
    report('');
    audio.current?.pause();
    const signal = control.current.signal;
    try {
      const form = new FormData();
      let blob = file;
      if (voice) {
        try {
          blob = await wave(file);
        } catch (e) {
          return report(e instanceof RangeError ? limit : invalid);
        }
      }
      if (signal.aborted) return;
      form.append('file', blob, voice ? 'voice.wav' : 'document.pdf');
      const res = await fetch('/api/v1/media/' + kind, {
        method: 'POST',
        body: form,
        headers: { 'X-CSRF-TOKEN': csrfToken },
        signal: AbortSignal.any([signal, AbortSignal.timeout(65000)]),
      });
      if (!res.ok)
        return report(
          (
            { 413: limit, 415: invalid, 422: invalid, 429: t.busy, 503: t.unavailable } as Record<
              number,
              string
            >
          )[res.status] || t.problem,
        );
      const data = await res.json();
      if (!data.text?.trim() || data.text.length > 10000) return report(invalid);
      const name = file instanceof File ? file.name.replace(/\.[^.]+$/, '').trim() : '';
      if (!signal.aborted) fill(name || t[(kind + 'Title') as keyof typeof t], data.text);
    } catch {
      report(t.problem);
    } finally {
      wait(false);
    }
  }
  function add() {
    const result = urlOf(url.trim());
    if (!result) return report(t.invalidLink);
    fill(result.hostname, result.href);
  }
  return (
    <dialog ref={dialog} id="media-panel" onClose={close} aria-labelledby="media-heading">
      <h2 id="media-heading">{t[(kind + 'Title') as keyof typeof t]}</h2>
      <p className="media-guide">{t[(kind + 'Help') as keyof typeof t]}</p>
      <div className="media-choices">
        {link ? (
          <input
            type="url"
            maxLength={10000}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') add();
            }}
            placeholder="https://"
            aria-label={t.address}
          />
        ) : (
          available && (
            <>
              <button type="button" disabled={busy || !!seconds} onClick={() => picker.current?.click()}>
                {voice ? t.audio : t.file}
              </button>
              <input
                hidden
                ref={picker}
                type="file"
                accept={voice ? 'audio/*' : '.pdf,application/pdf'}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  report('');
                  if (file.size > maxBytes) {
                    setSource(undefined);
                    return report(limit);
                  }
                  if (voice) setSource(file);
                  else void convert(file);
                }}
              />
              {voice && (
                <button id="media-record" disabled={busy} aria-pressed={!!seconds} onClick={record}>
                  {seconds
                    ? t.stop + ' · ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
                    : t.record}
                </button>
              )}
            </>
          )
        )}
      </div>
      {preview && <audio controls ref={audio} src={preview} />}
      <p role="status" className={error ? 'error' : ''}>
        {error || (!available || busy ? t.working : '')}
      </p>
      <div className="actions">
        <button id="media-cancel" type="button" onClick={close}>
          {t.cancel}
        </button>
        {(link || source) && (
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => (link ? add() : source && convert(source))}
          >
            {link ? t.add : t.transcribe}
          </button>
        )}
      </div>
    </dialog>
  );
}
