import type { Attachment, FileKind, Locator } from './types';

export type DraftAsset = {
  key: string;
  id?: number;
  kind: FileKind;
  name: string;
  size: number;
  file?: File;
  cover?: boolean;
  url?: string;
};

export function drafts(items: Attachment[] = []): DraftAsset[] {
  return items.map(({ id, kind, name, cover, size, sourceUrl }) => ({
    key: 'saved-' + id,
    id,
    kind,
    name,
    cover,
    size,
    url: sourceUrl,
  }));
}
export function addedFile(file: File, kind: FileKind): DraftAsset {
  return { key: crypto.randomUUID(), kind, name: file.name, size: file.size, file };
}
export function chooseCover(items: DraftAsset[], key?: string) {
  const cover =
    items.find((x) => x.kind === 'image' && (key ? x.key === key : x.cover)) ??
    items.find((x) => x.kind === 'image');
  return items.map((x) => ({ ...x, cover: x === cover }));
}
export function moveAsset(items: DraftAsset[], from: number, to: number) {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = items.slice();
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}
export function validateAssets(items: DraftAsset[]) {
  const photos = items.filter((x) => x.kind === 'image');
  if (photos.some((x) => x.file && !['image/jpeg', 'image/png', 'image/webp'].includes(x.file.type)))
    return 'imageType';
  if (photos.some((x) => x.size > 10 * 1024 * 1024)) return 'imageSize';
  if (items.length > 24 || photos.length > 20 || items.reduce((n, x) => n + x.size, 0) > 150 * 1024 * 1024)
    return 'tooManyFiles';
  if (items.some((a) => a.size > 30 * 1024 * 1024 || (a.file && !a.file.size))) return 'invalidFile';
  return '';
}
export function attachmentForm(
  items: DraftAsset[],
  title: string,
  body: string,
  language: string,
  revision?: number,
) {
  const form = new FormData();
  form.set('title', title);
  form.set('content', body);
  form.set('language', language);
  if (revision != null) form.set('revision', String(revision));
  let index = 0;
  const manifest = chooseCover(items).map(({ file, kind, id, url, cover }) => {
    if (id != null) return { id, cover };
    if (kind === 'web') return { kind, url };
    if (!file) throw Error('Missing original');
    form.append('files', file);
    return { file: index++, kind, cover };
  });
  form.set('attachments', JSON.stringify(manifest));
  return form;
}
// Extract recurring terms from the saved text only. These labels never
// participate in retrieval or alter the saved snapshot.
export function topics(blocks: string[]) {
  if (!Intl.Segmenter || !blocks.length) return [];
  const words = new Intl.Segmenter('zh', { granularity: 'word' });
  const freq = new Map<string, { word: string; score: number }>();
  for (const block of blocks) {
    const seen = new Set<string>();
    for (const token of words.segment(block)) {
      const word = token.segment;
      if (
        !token.isWordLike ||
        word.length > 32 ||
        !/\p{L}/u.test(word) ||
        word.length < (/\p{Script=Han}/u.test(word) ? 2 : 5)
      )
        continue;
      const key = word.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const current = freq.get(key) ?? { word, score: 0 };
      current.score++;
      freq.set(key, current);
    }
  }
  return Array.from(freq.values())
    .filter(({ score }) => score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ word }) => word);
}

export const filePath = (note: number, id: number) => '/api/v1/memories/' + note + '/attachments/' + id;
export function clock(ms: number) {
  const secs = Math.floor(ms / 1000);
  return Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
}
export function referenceLabel(item: Pick<Locator, 'kind' | 'position'>, zh: boolean) {
  if (item.kind === 'audio') return clock(item.position);
  if (zh) return '第 ' + item.position + { pdf: ' 页', web: ' 段', image: ' 个附件' }[item.kind];
  return { pdf: 'Page ', web: 'Paragraph ', image: 'Attachment ' }[item.kind] + item.position;
}
