// A single-file export embeds the same public assets as the static folder.
const inline: Record<string, string> = JSON.parse(document.querySelector('#assets')?.textContent || '{}');
export const asset = (path: string) => inline[path] ?? path;
