import { useEffect, useState } from 'react';
import { language } from './client';
import { chooseCover, filePath, moveAsset, type DraftAsset } from './attachments';

function Preview({ item, noteId }: { item: DraftAsset; noteId?: number }) {
  const [src, set] = useState('');
  useEffect(() => {
    if (!item.file || item.kind !== 'image') return;
    const url = URL.createObjectURL(item.file);
    set(url);
    return () => URL.revokeObjectURL(url);
  }, [item.file, item.kind]);
  if (item.kind !== 'image')
    return (
      <span className="file-stamp">
        {item.kind === 'web' ? 'URL' : item.kind === 'audio' ? 'AUD' : 'PDF'}
      </span>
    );
  const url = item.id && noteId ? filePath(noteId, item.id) + '/thumbnail' : src;
  return url ? <img alt={item.name} src={url} /> : null;
}

export function AttachmentTray({
  items,
  change,
  noteId,
  busy,
}: {
  items: DraftAsset[];
  change: (items: DraftAsset[]) => void;
  noteId?: number;
  busy: boolean;
}) {
  const [held, hold] = useState<number>();
  const t = (en: string, zh: string) => (language === 'zh' ? zh : en);
  if (!items.length) return null;
  return (
    <div className="attachment-tray">
      <div className="attachment-heading">
        <strong>
          {t('Attachments', '附件')} · {items.length}
        </strong>
        <span>{t('Drag or use arrows', '拖动或点箭头排序')}</span>
      </div>
      {items.map((item, i) => (
        <div
          className="attachment-row"
          key={item.key}
          draggable={!busy}
          onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', item.key);
            hold(i);
          }}
          onDragEnd={() => hold(undefined)}
          onDragOver={(e) => {
            if (held !== undefined) e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (!busy && held !== undefined) change(moveAsset(items, held, i));
            hold(undefined);
          }}
        >
          <Preview item={item} noteId={noteId} />
          <div className="attachment-info">
            <strong dir="auto">{item.name}</strong>
            <span>
              {item.kind === 'web' ? t('Article', '网页') : (item.size / 1048576).toFixed(2) + ' MiB'}
            </span>
          </div>
          <div className="attachment-controls">
            {item.kind === 'image' && (
              <button
                type="button"
                disabled={busy}
                aria-pressed={!!item.cover}
                aria-label={
                  (item.cover ? t('Cover', '封面') : t('Set cover', '设为封面')) + ' · ' + item.name
                }
                onClick={() => change(chooseCover(items, item.key))}
              >
                {item.cover ? t('Cover', '封面') : t('Set cover', '设为封面')}
              </button>
            )}
            {items.length > 1 &&
              [
                [-1, '↑', t('Move up', '上移')],
                [1, '↓', t('Move down', '下移')],
              ].map(([offset, arrow, label]) => (
                <button
                  key={arrow}
                  type="button"
                  aria-label={label + ' ' + item.name}
                  disabled={busy || i + Number(offset) < 0 || i + Number(offset) >= items.length}
                  onClick={() => change(moveAsset(items, i, i + Number(offset)))}
                >
                  {arrow}
                </button>
              ))}
            <button
              type="button"
              aria-label={t('Remove ', '移除 ') + item.name}
              disabled={busy}
              onClick={() => change(chooseCover(items.filter((x) => x.key !== item.key)))}
            >
              ×
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
