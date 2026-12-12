export function urlOf(value: string) {
  if (value.length > 10000 || !/^https?:\/\//i.test(value) || /\s/.test(value)) return;
  try {
    const url = new URL(value);
    if (!url.username && !url.password && url.href.length <= 10000) return url;
  } catch {
    return;
  }
}

export async function decodeNote(file: File, requireTitle: boolean) {
  if (!/\.(txt|md)$/i.test(file.name) || file.size > 50000) throw new Error('Invalid text file');
  const content = new TextDecoder('utf-8', { fatal: true })
    .decode(await file.arrayBuffer())
    .replace(/\r\n?/g, '\n');
  const name = file.name.replace(/\.[^.]+$/, '').trim();
  const title = name.length <= 120 ? name : '';
  if ((requireTitle && !title) || !content.trim() || content.includes('\0') || content.length > 10000)
    throw new Error('Invalid note');
  return { title, content };
}
export function tasks(content: string) {
  const rows = content
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => line.match(/^\s*[-*] \[([ xX])\]\s+(.+)$/));
  if (!rows.length || rows.some((row) => !row)) return null;
  return rows.slice(0, 5).map((row) => ({ done: row![1] !== ' ', label: row![2] }));
}
