/**
 * The native HTTPS stack owns both HttpOnly cookies. Only the CSRF token lives
 * in this instance. No credentials, answers, notes or image bytes go to storage.
 */
export type Language = 'en' | 'zh';
export type AnswerLanguage = Language | 'auto';
export type Filter = 'all' | 'favorites' | 'photos' | 'text' | 'voice';
export type Session = { username: string | null; csrfToken: string };
export type Profile = { username: string; displayName: string; email: string; bio: string; noteCount: number };
export type Usage = { imageCount: number; usedBytes: number; quotaBytes: number };
export type Caption = {
  title: string; photoDescription: string; alternateLanguage: string;
  alternateTitle: string; alternateDescription: string;
};
export type Note = Caption & {
  id: number; content: string; createdAt: string; hasImage: boolean; favorite: boolean; voice: boolean;
  recognizedText: string; analysisStatus: string;
};
export type Page = { notes: Note[]; more: boolean };
export type Photo = { uri: string; type: 'image/jpeg' | 'image/png'; name: string };
export type Reply = {
  status: 'answered' | 'insufficient' | 'indexing' | 'photoPending' | 'multipleNames' | 'needSubject';
  findings: { text: string; source: { id: number; title: string; quote: string } }[];
  captions?: Record<number, Caption>;
  correction?: { answer: string; reason: string; question: string };
};

export function photoCopy(note: Caption, language: Language) {
  const translated = language === note.alternateLanguage;
  return {
    title: (translated && note.alternateTitle) || note.title,
    description: (translated && note.alternateDescription) || note.photoDescription,
  };
}

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number) {
    super('Memora request failed');
    this.status = status;
  }
}

// The Go bridge accepts private IPv4 only. No paths, credentials or fallback to HTTP.
export function bridgeAddress(input: string): string {
  const match = /^(?:https:\/\/)?((?:\d{1,3}\.){3}\d{1,3})(?::(18443|8443))?\/?$/i.exec(input.trim());
  const ip = match?.[1];
  if (!ip) throw new ApiError(-1);
  const parts = ip.split('.');
  const b = Number(parts[1]);
  if (parts.some(n => String(Number(n)) !== n || Number(n) > 255)
    || !(parts[0] === '10' || (parts[0] === '192' && b === 168) || (parts[0] === '172' && b >= 16 && b <= 31))) {
    throw new ApiError(-1);
  }
  return 'https://' + ip + ':' + (match?.[2] || '8443');
}

export function answerLanguage(question: string, choice: AnswerLanguage): Language {
  return choice === 'auto' ? (/[\u3400-\u9fff\uf900-\ufaff]/.test(question) ? 'zh' : 'en') : choice;
}

export class Client {
  readonly origin: string;
  private csrf = '';
  onExpired?: () => void;

  constructor(address: string) { this.origin = bridgeAddress(address); }

  private async request<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json', Origin: this.origin };
    let payload: FormData | string | undefined;
    if (method !== 'GET') {
      if (path !== '/pair') {
        if (!this.csrf) throw new ApiError(401);
        headers['X-CSRF-TOKEN'] = this.csrf;
      }
      if (typeof body === 'string') {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
        payload = body;
      } else if (body instanceof FormData) {
        payload = body;
      } else if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
        payload = JSON.stringify(body);
      }
    }
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    signal?.addEventListener('abort', abort);
    const timer = setTimeout(abort, path === '/assistant' ? 180000 : payload instanceof FormData ? 90000 : 15000);
    try {
      const url = this.origin + (path === '/pair' ? '' : '/api/v1') + path;
      const response = await fetch(url, { method, headers, body: payload, credentials: 'include', signal: controller.signal });
      if (!response.ok) {
        if ((response.status === 401 || response.status === 403)
          && path !== '/pair' && path !== '/login' && path !== '/session') {
          this.csrf = '';
          this.onExpired?.();
        }
        throw new ApiError(response.status);
      }
      if (path === '/pair' || response.status === 204 || response.status === 202) return undefined as T;
      const raw = await response.text();
      return (raw ? JSON.parse(raw) : undefined) as T;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }

  async session() {
    const session = await this.request<Session>('/session');
    if (!session?.csrfToken) throw new ApiError(401);
    this.csrf = session.csrfToken;
    return session;
  }
  async pair(code: string) {
    if (!/^\d{12}$/.test(code)) throw new ApiError(-2);
    await this.request('/pair', 'POST', 'code=' + code);
    return this.session();
  }
  async login(username: string, password: string) {
    await this.request('/login', 'POST', 'username=' + encodeURIComponent(username.trim())
      + '&password=' + encodeURIComponent(password));
    const session = await this.session();
    if (!session.username) throw new ApiError(401);
    return session.username;
  }
  async logout() {
    await this.request('/logout', 'POST');
    this.csrf = '';
  }
  sendCode(email: string, reset: boolean) {
    return this.request<void>(reset ? '/reset-codes' : '/registration-codes', 'POST', {email});
  }
  register(email: string, password: string, code: string, username?: string) {
    return this.request<void>(username ? '/accounts' : '/password-reset', 'POST', {email, password, code, username});
  }
  profile() { return this.request<Profile>('/profile'); }
  usage() { return this.request<Usage>('/profile/storage'); }
  preference() { return this.request<{answerLanguage: AnswerLanguage}>('/profile/preferences'); }
  prefer(answerLanguage: AnswerLanguage) {
    return this.request('/profile/preferences', 'PUT', {answerLanguage});
  }
  browse(query: string, type: Filter, before?: number, signal?: AbortSignal) {
    return this.request<Page>('/memories/browse?type=' + type + '&q=' + encodeURIComponent(query.trim())
      + (before ? '&before=' + before : ''), 'GET', undefined, signal);
  }
  note(id: number) { return this.request<Note>('/memories/' + id); }
  original(id: number) { return this.origin + '/api/v1/memories/' + id + '/image'; }
  favorite(id: number, favorite: boolean) {
    return this.request<void>('/memories/' + id + '/favorite', 'PUT', {favorite});
  }
  retry(id: number) { return this.request<void>('/memories/' + id + '/retry-analysis', 'POST'); }
  save(title: string, content: string, language: Language, id?: number, image?: Photo) {
    let body: FormData | object = { title, content };
    if (image) {
      const form = new FormData();
      form.append('title', title);
      form.append('content', content);
      form.append('language', language);
      // React Native's multipart implementation accepts a native file descriptor.
      form.append('image', image as unknown as Blob);
      body = form;
    }
    return this.request<Note>(id ? '/memories/' + id : '/memories', id ? 'PUT' : 'POST', body);
  }
  remove(id: number) { return this.request<void>('/memories/' + id, 'DELETE'); }
  ask(question: string, choice: AnswerLanguage, scanAll: boolean, signal?: AbortSignal) {
    return this.request<Reply>('/assistant', 'POST', {
      question, language: answerLanguage(question, choice), scanAll,
    }, signal);
  }
}
