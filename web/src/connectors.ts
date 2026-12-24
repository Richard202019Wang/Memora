import type { Language } from './types';

export type Activity = {
  nextSync: string | null;
  retrying: boolean;
  history: { at: string; trigger: string; outcome: string; count: number; failed: number }[];
};

export interface Connector {
  activity?: Activity | null;
  provider: string;
  name: string;
  connected: boolean;
  intervalMinutes: number;
  status:
    | 'disconnected'
    | 'idle'
    | 'queued'
    | 'syncing'
    | 'partial'
    | 'complete'
    | 'login'
    | 'verification'
    | 'wrong-account'
    | 'network'
    | 'error';
  imported: number;
  images: number;
  expected: number | null;
  scanned: number;
  failed: number;
  lastSync: string | null;
  lastSeen: string | null;
}

export type Source = {
  provider: string;
  author?: string | null;
  kind: 'post' | 'video' | 'link';
  url: string;
};

export function sourceName(provider: string, language: Language, fallback?: string) {
  if (provider === 'rednote') return language === 'zh' ? '小红书' : 'Rednote';
  if (provider === 'github') return 'GitHub Stars';
  if (provider === 'bookmarks') return language === 'zh' ? '浏览器书签' : 'Browser bookmarks';
  return fallback || provider;
}

export function sourceHref(source: Source) {
  try {
    const url = new URL(source.url);
    if (url.protocol !== 'https:' || url.username || url.password) return;
    if (source.provider === 'rednote') {
      if (
        !['www.rednote.com', 'www.xiaohongshu.com'].includes(url.host) ||
        !/^\/explore\/[a-z0-9]{24}$/i.test(url.pathname)
      )
        return;
      return url.origin + url.pathname;
    }
    if (source.provider === 'github' && url.host !== 'github.com') return;
    return url.href;
  } catch {
    return;
  }
}

// The last inventory and the number of retained local notes can differ after a removal.
export function inventoryGap({ expected, scanned }: Pick<Connector, 'expected' | 'scanned'>) {
  return expected == null ? null : Math.max(0, expected - scanned);
}

export function staleSync(c: Pick<Connector, 'status' | 'lastSeen'>, now = Date.now()) {
  // The helper's server lease expires after five minutes without a heartbeat.
  return c.status === 'syncing' && (!c.lastSeen || now - Date.parse(c.lastSeen) > 300_000);
}

export const running = (c: Connector) =>
  c.status === 'queued' || (c.status === 'syncing' && !staleSync(c));
