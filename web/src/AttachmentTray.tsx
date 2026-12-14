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
  const [target, setTarget] = useState<number>();
  const indexAt = (x: number, y: number) => {
    const row = document.elementFromPoint(x, y)?.closest<HTMLElement>('.attachment-row');
    return row ? Number(row.dataset.slot) : undefined;
  };
  const t = (en: string, zh: string) => (language === 'zh' ? zh : en);
  if (!items.length) return null;
  return (
    <div className="attachment-tray">
      <div className="attachment-heading">
        <strong>
          {t('Attachments', '附件')} · {items.length}
        </strong>
        <span>{t('Drag to reorder', '拖动排序')}</span>
      </div>
      {items.map((item, i) => (
        <div
          className="attachment-row"
          data-slot={i}
          data-target={target === i}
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
            {items.length > 1 && (
              <label className="order-slot">
                <span
                  className="grip-dots"
                  aria-hidden="true"
                  onPointerDown={(e) => {
                    if (busy) return;
                    e.preventDefault();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    hold(i);
                  }}
                  onPointerMove={(e) => {
                    if (e.currentTarget.hasPointerCapture(e.pointerId))
                      setTarget(indexAt(e.clientX, e.clientY));
                  }}
                  onPointerCancel={() => {
                    hold(undefined);
                    setTarget(undefined);
                  }}
                  onPointerUp={(e) => {
                    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                    const slot = indexAt(e.clientX, e.clientY);
                    if (!busy && slot !== undefined) change(moveAsset(items, i, slot));
                    hold(undefined);
                    setTarget(undefined);
                  }}
                >
                  ⠿
                </span>
                <select
                  value={i}
                  disabled={busy}
                  aria-label={t('Position of ', '排序 · ') + item.name}
                  onChange={(e) => change(moveAsset(items, i, Number(e.target.value)))}
                >
                  {items.map((_, slot) => (
                    <option value={slot} key={slot}>
                      {slot + 1}
                    </option>
                  ))}
                </select>
              </label>
            )}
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
