import type { Language, Note, Session } from './types';
import { strings } from './strings';

export const endpoint = '/api/v1/memories';
export let language: Language = localStorage.getItem('memora.language') === 'zh' ? 'zh' : 'en';
export let csrfToken = '';
export const text = (key: string): string => strings[language][key as keyof typeof strings.en] ?? '';
export function setLanguage(value: Language) {
  language = value;
  document.documentElement.lang = value === 'zh' ? 'zh-CN' : 'en';
  localStorage.setItem('memora.language', value);
}
type Caption = Pick<
  Note,
  'title' | 'alternateLanguage' | 'alternateTitle' | 'photoDescription' | 'alternateDescription'
>;
export function photoTitle(note: Caption, locale: string = language) {
  return locale === note.alternateLanguage && note.alternateTitle ? note.alternateTitle : note.title;
}
export function photoDescription(note: Caption, locale: string = language) {
  return locale === note.alternateLanguage && note.alternateDescription
    ? note.alternateDescription
    : (note.photoDescription ?? '');
}
export async function read<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', signal: signal ?? AbortSignal.timeout(10000) });
  if (response.status === 401) location.reload();
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}
export async function session() {
  const value = await read<Session>('/api/v1/session');
  csrfToken = value.csrfToken;
  if (['8443', '18443'].includes(location.port)) value.providers = {};
  return value;
}
export async function write(url: string, method: string, data?: unknown, timeoutMs = 10000) {
  const body = data instanceof FormData || data instanceof URLSearchParams ? data : JSON.stringify(data);
  const headers = new Headers({ 'X-CSRF-TOKEN': csrfToken });
  if (typeof body === 'string') headers.set('Content-Type', 'application/json');
  const response = await fetch(url, {
    method,
    headers,
    body,
    signal: AbortSignal.timeout(body instanceof FormData ? 150000 : timeoutMs),
  });
  if (response.status === 403 || (response.status === 401 && url !== '/api/v1/login')) location.reload();
  return response;
}
export function notifyTabs() {
  localStorage.setItem('memora.session', crypto.randomUUID());
}
