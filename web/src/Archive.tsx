import { useEffect, useMemo, useRef, useState } from 'react';
import { endpoint, language, read, text, write } from './client';
import { urlOf } from './files';
import { filePath, referenceLabel, clock, topics } from './attachments';
import type { Attachment, Locator, Note, Segment } from './types';

function t(en: string, zh: string) {
  return language === 'zh' ? zh : en;
}
function label(kind: Attachment['kind']) {
  return {
    audio: t('Recording', '录音'),
    web: t('Article', '网页快照'),
    image: t('Photo', '照片'),
    pdf: 'PDF',
  }[kind];
}
function quote(body: string, highlight?: string) {
  if (!highlight) return body;
  const i = body.indexOf(highlight);
  if (i < 0) return body;
  return (
    <>
      {body.slice(0, i)}
      <mark>{highlight}</mark>
      {body.slice(i + highlight.length)}
    </>
  );
}
function Content({
  file,
  base,
  location,
  match,
}: {
  file: Attachment;
  base: string;
  location?: Locator;
  match?: string;
}) {
  const [segments, set] = useState<Segment[]>();
  const [failed, fail] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const focus = useRef<HTMLDivElement>(null);
  const image = file.kind === 'image',
    voice = file.kind === 'audio',
    pdf = file.kind === 'pdf',
    web = file.kind === 'web';
  const terms = useMemo(
    () => (web && segments ? topics(segments.map((s) => s.text)) : []),
    [segments, web],
  );
  const original = web ? urlOf(file.sourceUrl ?? '')?.href : base;
  useEffect(() => {
    // Image text can be ready while captioning is unavailable.
    if (file.analysisStatus !== 'ready' && !image) return;
    const c = new AbortController();
    read<Segment[]>(base + '/segments', c.signal)
      .then(set)
      .catch(() => {
        if (!c.signal.aborted) fail(true);
      });
    return () => c.abort();
  }, [base, file.analysisStatus, image]);
  useEffect(() => {
    if (segments && location) focus.current?.scrollIntoView({ block: 'nearest' });
  }, [segments, location]);
  function seek(position: number, play: boolean) {
    const player = audio.current;
    if (!player) return;
    player.currentTime = position / 1000;
    if (play) void player.play().catch(() => fail(true));
  }
  const page = pdf ? location?.position : undefined;
  return (
    <>
      {image && (
        <a className="original-photo" href={base} target="_blank" rel="noopener">
          <img alt={file.name} src={base} />
          <span>{text('original')} ↗</span>
        </a>
      )}
      {voice && (
        <audio
          aria-label={file.name}
          controls
          ref={audio}
          preload="metadata"
          src={base}
          onLoadedMetadata={() => {
            if (location) seek(location.position, false);
          }}
          onError={() => fail(true)}
        />
      )}
      <div className="archive-links">
        {!image && original && (
          <a rel="noopener noreferrer" target="_blank" href={original + (page ? '#page=' + page : '')}>
            {pdf
              ? t('Open PDF', '打开 PDF')
              : web
                ? t('Visit page', '访问原网页')
                : t('Open recording', '打开录音')}{' '}
            ↗
          </a>
        )}
        {(!web || file.analysisStatus === 'ready') && (
          <a href={base + '?download=true'} download>
            {web ? t('Download snapshot', '下载快照') : t('Download original', '下载原件')}
          </a>
        )}
      </div>
      {failed && (
        <small role="alert">
          {t('Preview unavailable. Try opening the original.', '暂时无法预览，请尝试打开原件。')}
        </small>
      )}
      {(web || image) && file.photoDescription && (
        <p className="caption">
          {(language === file.alternateLanguage && file.alternateDescription) || file.photoDescription}
        </p>
      )}
      {file.analysisStatus === 'ready' && !segments && !failed && (
        <small role="status">{text('loading')}</small>
      )}
      {terms.length > 0 && (
        <div className="article-terms" aria-label={t('Repeated terms', '正文关键词')}>
          {terms.map((word) => (
            <span key={word}>{word}</span>
          ))}
        </div>
      )}
      {segments && segments.length > 0 && (
        <details className="segments" open={!image || !!location}>
          <summary>
            {image
              ? t('Image text and descriptions', '图片文字与描述')
              : voice
                ? t('Transcript', '转写内容')
                : pdf
                  ? t('Text by page', '按页查看正文')
                  : t('Saved article', '已保存正文')}
          </summary>
          {segments.map((part) => {
            const selected = part.ordinal === location?.ordinal;
            const name = referenceLabel({ kind: file.kind, position: part.position }, language === 'zh');
            return (
              <div
                className="segment"
                key={part.ordinal}
                ref={selected ? focus : undefined}
                data-cited={selected}
              >
                {voice ? (
                  <button type="button" onClick={() => seek(part.position, true)}>
                    ▶ {clock(part.position)}
                  </button>
                ) : pdf ? (
                  <a target="_blank" rel="noopener" href={base + '#page=' + part.position}>
                    {name} ↗
                  </a>
                ) : web ? (
                  <span>{name}</span>
                ) : null}
                <p>{quote(part.text, selected ? match : undefined)}</p>
              </div>
            );
          })}
        </details>
      )}
    </>
  );
}

export function Archive({ note, location, match }: { note: Note; location?: Locator; match?: string }) {
  const [fresh, update] = useState<Note>();
  const [selected, select] = useState(location?.attachmentId);
  const [busy, wait] = useState(false);
  const [failed, fail] = useState(false);
  const current = fresh && (fresh.revision ?? 0) >= (note.revision ?? 0) ? fresh : note;
  const items = current.attachments ?? [];
  const active = items.find((item) => item.id === selected) ?? items.find((a) => a.cover) ?? items[0];
  const pending = items.some((item) => item.analysisStatus === 'pending');
  useEffect(() => {
    if (!pending) return;
    const c = new AbortController();
    const timer = setInterval(() => {
      read<Note>(endpoint + '/' + note.id, c.signal)
        .then((n) => {
          if (!c.signal.aborted) update(n);
        })
        .catch(() => {});
    }, 3800);
    return () => {
      clearInterval(timer);
      c.abort();
    };
  }, [pending, note.id]);
  if (!active) return null;
  const base = filePath(note.id, active.id);
  async function retry() {
    wait(true);
    fail(false);
    try {
      const result = await write(base + '/retry', 'POST', {});
      if (!result.ok) throw Error();
      update(await read<Note>(endpoint + '/' + note.id));
      document.dispatchEvent(new Event('memora:refresh'));
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  const cited = location && items.find((a) => a.id === location.attachmentId);
  return (
    <div className="archive">
      {location && !cited && <p role="status">{text('sourceMissing')}</p>}
      {items.length > 1 && (
        <div className="archive-rail" aria-label={t('Attachments', '附件')}>
          {items.map((item, i) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={active.id === item.id}
              aria-label={String(i + 1) + ' · ' + item.name}
              onClick={() => select(item.id)}
            >
              {item.kind === 'image' ? (
                <img alt="" loading="lazy" src={filePath(note.id, item.id) + '/thumbnail'} />
              ) : (
                <span>{label(item.kind)}</span>
              )}
            </button>
          ))}
        </div>
      )}
      <div className="attachment-heading">
        <strong>{active.name}</strong>
        <span>
          {items.indexOf(active) + 1} / {items.length}
        </span>
      </div>
      {active.analysisStatus === 'pending' && (
        <p role="status">{t('Saved · Preparing searchable text…', '已保存，正在提取可搜索的文字…')}</p>
      )}
      {active.analysisStatus === 'failed' && (
        <p role="status">
          {active.kind === 'web'
            ? t('Link saved. Could not read this page.', '已保留网址，未能提取正文。')
            : t('Original saved. Processing is incomplete.', '已保留原件，未能完成识别。')}{' '}
          <button type="button" disabled={busy} onClick={retry}>
            {t('Retry', '重试')}
          </button>
        </p>
      )}
      {failed && <p role="alert">{text('failure')}</p>}
      <Content
        key={active.id + ':' + active.analysisStatus}
        file={active}
        base={base}
        location={cited?.id === active.id ? location : undefined}
        match={match}
      />
    </div>
  );
}
