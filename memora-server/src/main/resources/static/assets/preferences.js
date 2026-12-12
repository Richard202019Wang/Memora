// Account preferences are explicit. The Ask selector remains a temporary override.
(() => {
  const url = '/api/v1/profile/preferences';
  const strings = {
    en: {
      title: 'Default answer language', auto: 'Match my question',
      help: 'You can still choose another language when asking a question.',
      save: 'Save', retry: 'Retry', saved: 'Answer language saved.', saving: 'Saving…',
      loading: 'Loading your preference…', loadFailed: 'Could not load your preference.',
      saveFailed: 'Your change was not saved. Try again.'
    },
    zh: {
      title: '默认回答语言', auto: '跟随提问语言',
      help: '提问时仍可以单独选择其他语言。',
      save: '保存', retry: '重试', saved: '回答语言已保存。', saving: '正在保存…',
      loading: '正在加载偏好设置…', loadFailed: '无法加载偏好设置。',
      saveFailed: '修改未保存，请重试。'
    }
  };
  const ask = document.querySelector('#answer-language');
  const form = document.createElement('form');
  form.id = 'answer-preferences';
  const label = document.createElement('label');
  const select = document.createElement('select');
  label.htmlFor = select.id = 'default-answer-language';
  select.name = 'answerLanguage';
  select.append(new Option('', 'auto'), new Option('English', 'en'), new Option('简体中文', 'zh'));
  const hint = document.createElement('p');
  hint.id = 'answer-preference-help';
  select.setAttribute('aria-describedby', hint.id);
  const button = document.createElement('button');
  button.id = 'save-answer-language';
  button.type = 'submit';
  button.className = 'primary';
  const controls = document.createElement('div');
  controls.append(select, button);
  const notice = document.createElement('p');
  notice.setAttribute('role', 'status');
  notice.id = 'answer-preference-status';
  form.append(label, hint, controls, notice);
  document.querySelector('#account-page .member').append(form);

  let saved = null;
  let state = 'loading';
  let version = 0;
  let override = 0;
  ask.addEventListener('change', () => override++);

  function render() {
    const copy = document.documentElement.lang.startsWith('zh') ? strings.zh : strings.en;
    label.textContent = copy.title;
    hint.textContent = copy.help;
    select.options[0].text = copy.auto;
    const busy = state === 'saving' || state === 'loading';
    select.disabled = busy || !saved;
    button.disabled = busy || select.value === saved;
    button.textContent = state === 'loadFailed' ? copy.retry : copy.save;
    notice.classList.toggle('error', state === 'loadFailed' || state === 'saveFailed');
    notice.textContent = copy[state] || '';
  }

  async function sync(save) {
    const request = ++version;
    const before = override;
    state = save ? 'saving' : 'loading';
    render();
    try {
      const result = save
        ? await write(url, 'PUT', {answerLanguage: select.value})
        : await fetch(url, {cache: 'no-store', signal: AbortSignal.timeout(10000)});
      if (result.status === 401) return location.reload();
      if (!result.ok) throw new Error();
      const {answerLanguage} = await result.json();
      if (request !== version) return;
      if (!['auto', 'en', 'zh'].includes(answerLanguage)) throw new Error();
      saved = select.value = answerLanguage;
      // A slow network response must not undo a choice just made in Ask.
      if (override === before) ask.value = saved;
      state = save ? 'saved' : '';
    } catch {
      if (request !== version) return;
      state = save ? 'saveFailed' : 'loadFailed';
    }
    render();
  }

  select.onchange = () => { state = ''; render(); };
  form.onsubmit = event => {
    event.preventDefault();
    if (!button.disabled) sync(saved !== null);
  };
  document.addEventListener('memora:language', render);
  document.addEventListener('memora:signed-in', () => {
    saved = null;
    ask.value = select.value = 'auto';
    sync(false);
  });
  render();
})();
