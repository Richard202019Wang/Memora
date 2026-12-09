const strings = {
  en: {
    language: '简体中文', heading: 'My notes', compose: 'New note', recent: 'Recent notes',
    username: 'Username', password: 'Password', login: 'Sign in', register: 'Create account',
    switchRegister: 'Create a new account', switchLogin: 'Already registered? Sign in', logout: 'Sign out',
    rules: 'Username: 3–40 letters (A–Z, a–z), digits, dots, underscores or hyphens. Use a unique passphrase of 15–128 characters.',
    email: 'Email address', code: 'Verification code', send: 'Send code', repeat: 'Confirm password',
    sent: 'Code sent. It expires in 10 minutes.', badCode: 'Invalid or expired code. Check your email or request another.',
    mismatch: 'Passwords do not match.', limited: 'Too many attempts. Please try again later.',
    disabled: 'Email delivery needs to be configured on this Mac.', preview: 'Local test only. Use a name ending in @example.test.',
    inbox: 'Open test inbox', deliveryError: 'Could not send a code. Check the mail settings.',
    unavailable: 'Not configured', otherSignIn: 'Other sign-in options',
    google: 'Continue with Google', chooseName: 'Choose your Memora username',
    nameRules: 'Use 3–40 letters (A–Z, a–z), digits, dots, underscores or hyphens. You can only choose this once.',
    nameTaken: 'That username is taken. Try another.', continue: 'Open my notebook',
    socialError: 'Sign-in failed. Please try again.',
    conflict: 'Username or email already registered. Sign in or request a new code with different details.', invalid: 'Check your username and password.',
    offline: 'Could not connect. Refresh and try again.', edit: 'Edit', remove: 'Delete',
    confirm: 'Permanently delete this note?', change: 'Edit note', update: 'Save changes', cancel: 'Cancel',
    failure: 'Could not complete the action. Refresh and try again.',
    title: 'Title', body: 'What would you like to remember?', save: 'Save note',
    refresh: 'Refresh', loading: 'Loading…', empty: 'Your first note will appear here.',
    saved: 'Note saved', required: 'Enter a title and some text.',
    loadError: 'Could not load notes. Try refreshing.', saveError: 'Save failed. Your draft is still here.'
  },
  zh: {
    language: 'English', heading: '我的笔记', compose: '新建笔记', recent: '最近的笔记',
    username: '用户名', password: '密码', login: '登录', register: '创建账号',
    switchRegister: '注册新账号', switchLogin: '已有账号？登录', logout: '退出登录',
    rules: '用户名为 3–40 位英文字母、数字、点、下划线或短横线。请使用 15–128 位不易猜到的独立密码。',
    email: '邮箱地址', code: '邮箱验证码', send: '发送验证码', repeat: '确认密码',
    sent: '验证码已发送，10 分钟内有效。', badCode: '验证码错误或已失效，请检查邮箱或重新获取。',
    mismatch: '两次输入的密码不一致。', limited: '操作过于频繁，请稍后再试。',
    disabled: '需要先在这台 Mac 上配置邮件发送。', preview: '本机测试模式，请使用以 @example.test 结尾的地址。',
    inbox: '打开测试收件箱', deliveryError: '验证码发送失败，请检查邮件设置。',
    unavailable: '尚未配置', otherSignIn: '其他登录方式',
    google: '使用 Google 登录', chooseName: '设置你的 Memora 用户名',
    nameRules: '请输入 3–40 位英文字母、数字、点、下划线或短横线。用户名只能设置一次。',
    nameTaken: '此用户名已被占用，请换一个。', continue: '进入我的笔记',
    socialError: '登录失败，请重试。',
    conflict: '用户名或邮箱已注册，请登录或更换信息后重新获取验证码。', invalid: '请检查用户名和密码。',
    offline: '无法连接，请刷新重试。', edit: '编辑', remove: '删除',
    confirm: '确定永久删除这条笔记吗？', change: '编辑笔记', update: '保存修改', cancel: '取消',
    failure: '操作失败，请刷新重试。',
    title: '标题', body: '有什么想记下来的？', save: '保存笔记',
    refresh: '刷新', loading: '正在加载…', empty: '保存第一条笔记后，它会出现在这里。',
    saved: '笔记已保存', required: '请填写标题和正文。',
    loadError: '笔记加载失败，请刷新重试。', saveError: '保存失败，草稿已保留。'
  }
};

const endpoint = '/api/v1/memories';
const editor = document.querySelector('#editor');
const notes = document.querySelector('#notes');
const statusLabel = document.querySelector('#status');
const refresh = document.querySelector('#refresh');
let language = localStorage.getItem('memora.language') === 'zh' ? 'zh' : 'en';
const text = key => strings[language][key];
let records = [];
let listMessage = 'loading';
let requestId = 0;

const access = document.querySelector('#access');
const workspace = document.querySelector('#workspace');
const onboarding = document.querySelector('#onboarding');
const profile = document.querySelector('#profile');
const nameError = document.querySelector('#name-error');
const credentials = document.querySelector('#credentials');
const authStatus = document.querySelector('#auth-status');
const logout = document.querySelector('#logout');
const cancel = document.querySelector('#cancel');
let registering = false;
let csrfToken;
let editingId = null;
let mailMode = 'disabled';
let providers = {};
let resendAt = 0;
let sending = false;
const verification = document.querySelector('#verification');
const sendCode = document.querySelector('#send-code');
const emailField = credentials.elements.email;

function renderSend() {
  const seconds = Math.ceil((resendAt - Date.now()) / 1000);
  sendCode.disabled = sending || seconds > 0 || mailMode === 'disabled';
  sendCode.textContent = seconds > 0 ? seconds + 's' : text('send');
}

function renderAuthOptions() {
  verification.hidden = verification.disabled = !registering;
  document.querySelector('#repeat').hidden = credentials.elements.confirmation.disabled = !registering;
  credentials.elements.password.minLength = registering ? 15 : 8;
  emailField.pattern = mailMode === 'preview' ? '.+@example[.]test' : '.+';
  const info = document.querySelector('#mail-info');
  info.textContent = mailMode === 'smtp' ? '' : text(mailMode);
  if (mailMode === 'preview') {
    const link = element('a', text('inbox'));
    link.href = 'http://127.0.0.1:18025/';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    info.append(' ', link);
  }
  const google = element(providers.google ? 'a' : 'button', text('google'));
  if (providers.google) {
    google.href = providers.google;
  } else {
    google.type = 'button';
    google.disabled = true;
    google.append(element('span', text('unavailable')));
  }
  document.querySelector('#providers').replaceChildren(element('p', text('otherSignIn')), google);
  renderSend();
}

sendCode.onclick = async () => {
  if (!emailField.reportValidity() || sending) return;
  sending = true;
  renderSend();
  authStatus.textContent = '';
  try {
    const response = await write('/api/v1/registration-codes', 'POST', { email: emailField.value });
    if (response.ok) {
      resendAt = Date.now() + 60000;
      const tick = setInterval(() => {
        renderSend();
        if (Date.now() >= resendAt) clearInterval(tick);
      }, 1000);
    }
    authStatus.textContent = text(response.ok ? 'sent' : response.status === 429 ? 'limited' : 'deliveryError');
  } catch {
    authStatus.textContent = text('offline');
  } finally {
    sending = false;
    renderSend();
  }
};


function element(tag, content) {
  const node = document.createElement(tag);
  node.textContent = content;
  return node;
}

function renderNotes() {
  if (listMessage) {
    notes.replaceChildren(element('p', text(listMessage)));
    return;
  }
  const format = new Intl.DateTimeFormat(document.documentElement.lang, {
    dateStyle: 'medium', timeStyle: 'short'
  });
  notes.replaceChildren(...records.map(note => {
    const card = document.createElement('article');
    const time = element('time', format.format(new Date(note.createdAt)));
    time.dateTime = note.createdAt;
    card.append(element('h3', note.title), element('p', note.content), time);
    const buttons = element('div', '');
    buttons.className = 'note-actions';
    const edit = element('button', text('edit'));
    edit.onclick = () => {
      editingId = note.id;
      editor.elements.title.value = note.title;
      editor.elements.content.value = note.content;
      renderLanguage();
      editor.elements.title.focus();
    };
    const remove = element('button', text('remove'));
    remove.className = 'danger';
    remove.onclick = async () => {
      if (!confirm(text('confirm'))) return;
      try {
        const response = await write(endpoint + '/' + note.id, 'DELETE');
        if (!response.ok) throw new Error();
        if (editingId === note.id) resetEditor();
        await loadNotes();
      } catch {
        statusLabel.textContent = text('failure');
      }
    };
    buttons.append(edit, remove);
    card.append(buttons);
    return card;
  }));
}

function resetEditor() {
  editingId = null;
  editor.reset();
  renderLanguage();
}

function renderLanguage() {
  renderAuthOptions();
  document.querySelector('#auth-title').textContent = text(registering ? 'register' : 'login');
  document.querySelector('#submit-auth').textContent = text(registering ? 'register' : 'login');
  document.querySelector('#switch-auth').textContent = text(registering ? 'switchLogin' : 'switchRegister');
  document.querySelector('#rules').hidden = !registering;
  credentials.elements.password.autocomplete = registering ? 'new-password' : 'current-password';
  authStatus.textContent = '';
  cancel.hidden = editingId === null;
  document.querySelector('#save').dataset.text = editingId === null ? 'save' : 'update';
  document.querySelector('#workspace h2').dataset.text = editingId === null ? 'compose' : 'change';
  document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
  document.querySelectorAll('[data-text]').forEach(node => node.textContent = text(node.dataset.text));
  document.querySelectorAll('[data-hint]').forEach(node => {
    node.placeholder = text(node.dataset.hint);
    node.setAttribute('aria-label', node.placeholder);
  });
  statusLabel.textContent = '';
  renderNotes();
}

async function loadNotes() {
  const id = ++requestId;
  refresh.disabled = true;
  try {
    const response = await fetch(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (response.status === 401) return location.reload();
    if (!response.ok) throw new Error();
    const result = await response.json();
    if (id !== requestId) return;
    records = result;
    listMessage = records.length ? '' : 'empty';
  } catch {
    if (id !== requestId) return;
    listMessage = 'loadError';
  } finally {
    if (id === requestId) refresh.disabled = false;
  }
  renderNotes();
}

editor.addEventListener('submit', async event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(editor));
  if (!data.title.trim() || !data.content.trim()) {
    statusLabel.textContent = text('required');
    return;
  }
  statusLabel.textContent = '';
  for (const field of editor.elements) field.disabled = true;
  try {
    const response = editingId === null
      ? await write(endpoint, 'POST', data)
      : await write(endpoint + '/' + editingId, 'PUT', data);
    if (!response.ok) throw new Error();
    resetEditor();
    statusLabel.textContent = text('saved');
    await loadNotes();
  } catch {
    statusLabel.textContent = text('saveError');
  } finally {
    for (const field of editor.elements) field.disabled = false;
  }
});

editor.addEventListener('input', () => statusLabel.textContent = '');
document.querySelector('#language').addEventListener('click', () => {
  language = language === 'en' ? 'zh' : 'en';
  localStorage.setItem('memora.language', language);
  renderLanguage();
});
refresh.addEventListener('click', loadNotes);
cancel.addEventListener('click', resetEditor);

async function write(url, method, data) {
  const form = data instanceof URLSearchParams;
  const response = await fetch(url, {
    method,
    headers: {
      'X-CSRF-TOKEN': csrfToken,
      'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json'
    },
    body: form ? data : JSON.stringify(data),
    signal: AbortSignal.timeout(10000)
  });
  if (response.status === 403 || (response.status === 401 && url !== '/api/v1/login')) {
    location.reload();
  }
  return response;
}

async function loadSession() {
  const response = await fetch('/api/v1/session', { cache: 'no-store' });
  if (!response.ok) throw new Error();
  const session = await response.json();
  csrfToken = session.csrfToken;
  providers = session.providers;
  mailMode = session.mailMode;
  renderAuthOptions();
  document.querySelector('#identity').textContent = session.username || '';
  access.hidden = Boolean(session.username || session.needsUsername);
  onboarding.hidden = !session.needsUsername;
  logout.hidden = !access.hidden;
  workspace.hidden = !session.username;
  if (session.needsUsername) profile.elements.username.focus();
  if (session.username) await loadNotes();
}

profile.onsubmit = async event => {
  event.preventDefault();
  const submit = profile.querySelector('button');
  submit.disabled = true;
  nameError.textContent = '';
  try {
    const result = await write('/api/v1/google-profile', 'POST', { username: profile.elements.username.value });
    if (!result.ok) {
      nameError.textContent = text(({409: 'nameTaken', 429: 'limited', 400: 'nameRules'})[result.status] || 'failure');
      return;
    }
    await loadSession();
    localStorage.setItem('memora.session', crypto.randomUUID());
  } catch {
    nameError.textContent = text('offline');
  } finally {
    submit.disabled = false;
  }
};

document.querySelector('#switch-auth').onclick = () => {
  registering = !registering;
  credentials.elements.password.value = '';
  credentials.elements.confirmation.value = '';
  renderLanguage();
};

credentials.onsubmit = async event => {
  event.preventDefault();
  const input = Object.fromEntries(new FormData(credentials));
  document.querySelector('#submit-auth').disabled = true;
  authStatus.textContent = '';
  try {
    if (!csrfToken) await loadSession();
    if (registering) {
      if (input.password !== input.confirmation) {
        authStatus.textContent = text('mismatch');
        return;
      }
      delete input.confirmation;
      const created = await write('/api/v1/accounts', 'POST', input);
      if (!created.ok) {
        const errors = {409: 'conflict', 422: 'badCode', 429: 'limited'};
        authStatus.textContent = text(errors[created.status] || 'rules');
        return;
      }
      registering = false;
      renderLanguage();
    }
    const login = await write('/api/v1/login', 'POST', new URLSearchParams({ username: input.username, password: input.password }));
    if (!login.ok) {
      authStatus.textContent = text(login.status === 429 ? 'limited' : 'invalid');
      return;
    }
    credentials.reset();
    await loadSession();
    localStorage.setItem('memora.session', crypto.randomUUID());
  } catch {
    authStatus.textContent = text('offline');
  } finally {
    document.querySelector('#submit-auth').disabled = false;
  }
};

logout.onclick = async () => {
  try {
    const response = await write('/api/v1/logout', 'POST');
    if (!response.ok) throw new Error();
    localStorage.setItem('memora.session', crypto.randomUUID());
    location.reload();
  } catch {
    statusLabel.textContent = text('failure');
  }
};

window.addEventListener('storage', event => {
  if (event.key === 'memora.session') location.reload();
});
renderLanguage();
loadSession().catch(() => authStatus.textContent = text('offline'));
if (new URLSearchParams(location.search).get('login') === 'failed') authStatus.textContent = text('socialError');
