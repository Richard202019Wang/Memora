const strings = {
  en: {
    language: '简体中文', heading: 'My notes', compose: 'New note', recent: 'Recent notes',
    notice: 'Local preview · Notes are cleared when the server restarts.',
    title: 'Title', body: 'What would you like to remember?', save: 'Save note',
    refresh: 'Refresh', loading: 'Loading…', empty: 'Your first note will appear here.',
    saved: 'Note saved', required: 'Enter a title and some text.',
    loadError: 'Could not load notes. Try refreshing.', saveError: 'Save failed. Your draft is still here.'
  },
  zh: {
    language: 'English', heading: '我的笔记', compose: '新建笔记', recent: '最近的笔记',
    notice: '本地预览 · 服务重启后，笔记会被清空。',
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
    return card;
  }));
}

function renderLanguage() {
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
    const response = await fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data), signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error();
    editor.reset();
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
renderLanguage();
loadNotes();
