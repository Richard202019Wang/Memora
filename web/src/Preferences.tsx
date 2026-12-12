import { useEffect, useRef, useState } from 'react';
import { write, language } from './client';
const url = '/api/v1/profile/preferences';
const strings = {
  en: {
    title: 'Default answer language',
    auto: 'Match my question',
    help: 'You can still choose another language when asking a question.',
    save: 'Save',
    retry: 'Retry',
    saved: 'Answer language saved.',
    saving: 'Saving…',
    loading: 'Loading your preference…',
    loadFailed: 'Could not load your preference.',
    saveFailed: 'Your change was not saved. Try again.',
  },
  zh: {
    title: '默认回答语言',
    auto: '跟随提问语言',
    help: '提问时仍可以单独选择其他语言。',
    save: '保存',
    retry: '重试',
    saved: '回答语言已保存。',
    saving: '正在保存…',
    loading: '正在加载偏好设置…',
    loadFailed: '无法加载偏好设置。',
    saveFailed: '修改未保存，请重试。',
  },
};
type State = 'loading' | 'saved' | 'saving' | 'loadFailed' | 'saveFailed' | '';
export function usePreferences() {
  const t = strings[language];
  const [saved, save] = useState('');
  const [value, set] = useState('auto');
  const [answerLanguage, answer] = useState('auto');
  const [state, report] = useState<State>('loading');
  const before = useRef(0),
    request = useRef(0);
  async function sync(update: boolean) {
    const id = ++request.current,
      epoch = before.current;
    report(update ? 'saving' : 'loading');
    try {
      const res = update
        ? await write(url, 'PUT', { answerLanguage: value })
        : await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
      if (res.status === 401) return location.reload();
      if (!res.ok) throw new Error();
      const next = (await res.json()).answerLanguage;
      if (!['auto', 'zh', 'en'].includes(next)) throw new Error();
      if (id !== request.current) return;
      set(next);
      save(next);
      if (epoch === before.current) answer(next);
      report(update ? 'saved' : '');
    } catch {
      if (id === request.current) report(update ? 'saveFailed' : 'loadFailed');
    }
  }
  useEffect(() => {
    void sync(false);
    return () => {
      request.current++;
    };
  }, []);
  const busy = state === 'saving' || state === 'loading';
  const form = (
    <form
      id="answer-preferences"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void sync(!!saved);
      }}
    >
      <label htmlFor="default-answer-language">{t.title}</label>
      <p id="answer-preference-help">{t.help}</p>
      <div>
        <select
          id="default-answer-language"
          aria-describedby="answer-preference-help"
          value={value}
          disabled={busy || !saved}
          name="answerLanguage"
          onChange={(e) => {
            set(e.target.value);
            report('');
          }}
        >
          <option value="auto">{t.auto}</option>
          <option value="en">English</option>
          <option value="zh">简体中文</option>
        </select>
        <button
          type="submit"
          className="primary"
          disabled={busy || saved === value}
          id="save-answer-language"
        >
          {state === 'loadFailed' ? t.retry : t.save}
        </button>
      </div>
      <p role="status" id="answer-preference-status" className={state.endsWith('Failed') ? 'error' : ''}>
        {state && t[state]}
      </p>
    </form>
  );
  return {
    form,
    answerLanguage,
    onLanguageChange: (v: string) => {
      before.current++;
      answer(v);
    },
  };
}
