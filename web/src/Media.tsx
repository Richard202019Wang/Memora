import { useEffect, useRef, useState } from 'react';
import { language } from './client';
import { addedFile, type DraftAsset } from './attachments';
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
    linkHelp: 'Use a public web address. Turn off article capture to save only a link.',
    pdfHelp: 'Attach an original PDF up to 30 MiB. Your Mac indexes selectable text by page after saving.',
    voiceHelp:
      'Keep the original recording and transcribe it locally after saving. Up to 10 minutes and 30 MiB.',
    unavailable:
      'This importer needs local tools on your Mac. Run scripts/media-setup.sh, then reopen this panel.',
    noMic: 'Microphone unavailable. Check permission or choose a recording instead.',
    invalidLink: 'Enter an http or https link without a username or password.',
    invalidPdf: 'Choose an unlocked PDF with selectable text. For scans, attach a screenshot instead.',
    invalidVoice: 'Try a recording with clear speech in a format your browser plays.',
    limitPdf: 'Choose a PDF up to 30 MiB.',
    limitVoice: 'Choose audio up to 30 MiB and 10 minutes.',
    busy: 'Another import is in progress. Try again in a moment.',
    problem: 'Could not reach the importer. Check the connection and try again.',
    record: 'Record',
    stop: 'Stop',
    audio: 'Choose audio',
    file: 'Choose PDF',
    cancel: 'Cancel',
    working: 'Preparing a preview…',
    transcribe: 'Attach recording',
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
    linkHelp: '请输入公开网址。仅保存链接时请关闭下方正文提取选项。',
    pdfHelp: '添加 PDF 原件，最大 30 MiB。保存后将在本机按页提取可复制文字。',
    voiceHelp: '保存录音原件并在本机转写，最长 10 分钟，最大 30 MiB。',
    unavailable: '请先在 Mac 上运行 scripts/media-setup.sh 安装本地工具，然后重新打开此窗口。',
    noMic: '麦克风不可用。请检查权限或选择已有录音。',
    invalidLink: '请输入不含用户名和密码的 http 或 https 网址。',
    invalidPdf: '请选择未加密且可复制文字的 PDF。扫描件可截屏后作为图片上传。',
    invalidVoice: '请选择浏览器可播放且语音清晰的录音。',
    limitPdf: 'PDF 最大 30 MiB。',
    limitVoice: '音频最长 10 分钟，最大 30 MiB。',
    busy: '另一份文件正在处理，请稍后再试。',
    problem: '无法连接导入服务，请检查网络后重试。',
    record: '开始录音',
    stop: '结束录音',
    audio: '选择音频',
    file: '选择 PDF',
    cancel: '取消',
    working: '正在生成预览…',
    transcribe: '添加录音',
    add: '使用链接',
    address: '网址',
  },
};
const paths = {
  link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
  pdf: 'M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h6',
  voice: 'M9 5a3 3 0 1 1 6 0v7a3 3 0 1 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v4',
};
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

const maxBytes = 30 * 1024 * 1024;
export function MediaPanel({
  kind,
  close,
  fill,
}: {
  kind: Kind;
  close: () => void;
  fill: (title: string, body: string, asset?: DraftAsset) => void;
}) {
  const t = words[language],
    voice = kind === 'voice',
    link = kind === 'link';
  const dialog = useDialog(),
    picker = useRef<HTMLInputElement>(null),
    audio = useRef<HTMLAudioElement>(null);
  const [url, setUrl] = useState('');
  const [snapshot, archive] = useState(true);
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
      tick(600);
      // Leave headroom for the last audio frame and the recorder stop event.
      const end = Date.now() + 599000;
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
  function attach(file: Blob) {
    audio.current?.pause();
    const ext = file.type.includes('mp4') ? 'm4a' : file.type.includes('ogg') ? 'ogg' : 'webm';
    const source = file instanceof File ? file : new File([file], 'Recording.' + ext, { type: file.type });
    fill('', '', addedFile(source, voice ? 'audio' : 'pdf'));
  }
  function add() {
    const result = urlOf(url.trim());
    if (!result || (snapshot && result.href.length > 2048)) return report(t.invalidLink);
    fill(
      result.hostname,
      result.href,
      snapshot
        ? { key: crypto.randomUUID(), kind: 'web', name: result.hostname, size: 0, url: result.href }
        : undefined,
    );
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
                else void attach(file);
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
        )}
      </div>
      {link && (
        <label className="archive-link">
          <input type="checkbox" checked={snapshot} onChange={(e) => archive(e.target.checked)} />
          {language === 'zh'
            ? '保存后由 Mac 访问该网址并提取公开正文'
            : 'Fetch public article text from this Mac after saving'}
        </label>
      )}
      {preview && <audio controls ref={audio} src={preview} />}
      <p role="status" className={error ? 'error' : ''}>
        {error || (busy ? t.working : '')}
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
            onClick={() => (link ? add() : source && attach(source))}
          >
            {link ? t.add : t.transcribe}
          </button>
        )}
      </div>
    </dialog>
  );
}
