// One submission token survives network retries. Files never enter browser storage.
(() => {
  const strings = {
    en: {
      open: 'Import', title: 'Import notes', close: 'Close', choose: 'Choose text or Markdown files',
      help: 'Select up to 50 UTF-8 files. Each file becomes one note. File names become titles.',
      limits: 'TXT or MD · Up to 10,000 characters each',
      invalid: 'Choose 1–50 non-empty .txt or .md files in UTF-8. Each title can have up to 120 characters and each note up to 10,000.',
      review: 'Review your files', save: 'Start import', busy: 'Preparing…', pending: 'Importing notes',
      complete: 'Import complete', paused: 'Import paused', stopped: 'Import stopped',
      saved: '{saved} of {total} notes saved', problem: 'Could not confirm progress. Check the connection and retry.',
      retry: 'Retry', more: 'Import more', resume: 'Resume', stop: 'Stop import', confirm: 'Discard remaining files?',
      progress: 'You can close this window. Search indexes update in the background.',
      stopping: 'Saved notes stay in your collection. Unfinished files will be discarded.',
      ready: 'You can find saved notes in your collection. Search indexes update in the background.',
      advice: 'Saved notes are safe. Resume to retry the remaining files.', cancel: 'Keep import', conflict: 'Another import is active.',
      offline: 'Check progress', preview: 'Import these files only after checking their names.',
    },
    zh: {
      open: '导入', title: '批量导入笔记', close: '关闭', choose: '选择文本或 Markdown 文件',
      help: '可选择最多 50 个 UTF-8 文件。每个文件将单独保存为一篇笔记，文件名作为标题。',
      limits: 'TXT 或 MD · 每篇最多 10,000 个字符',
      invalid: '请选择 1–50 个非空的 UTF-8 编码 .txt 或 .md 文件。每个标题最多 120 个字符，正文最多 10,000 个字符。',
      review: '确认导入文件', save: '开始导入', busy: '正在准备…', pending: '正在导入笔记',
      complete: '导入完成', paused: '导入已暂停', stopped: '已停止导入',
      saved: '已保存 {saved} / {total} 篇笔记', problem: '暂时无法确认进度，请检查网络后重试。',
      retry: '重试', more: '继续导入', resume: '继续', stop: '停止导入', confirm: '丢弃剩余文件？',
      progress: '可关闭窗口，搜索索引会在后台更新。',
      stopping: '已保存的笔记会保留，未完成的文件将被丢弃。',
      ready: '已保存的笔记可在灵感板中查看。搜索索引会在后台更新。',
      advice: '已保存的笔记不会丢失，点击继续可重试剩余文件。', cancel: '保留任务', conflict: '另一个导入任务正在进行。',
      offline: '查看进度', preview: '请确认文件名后开始导入。',
    }
  };
  const wrapping = document.createElement('div');
  wrapping.className = 'batch-tools';
  wrapping.innerHTML = `<button type="button" id="batch-open"><svg width="17" height="17" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 16V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/></svg><span></span></button>`;
  document.querySelector('.board-heading').append(wrapping);
  const dialog = document.createElement('dialog');
  dialog.id = 'batch-dialog';
  dialog.setAttribute('aria-labelledby', 'batch-title');
  dialog.innerHTML = `
    <div class="reader-top"><h2 id="batch-title"></h2><button type="button" id="batch-close">×</button></div>
    <p id="batch-caption"></p>
    <button type="button" id="batch-choose"><span></span><small></small></button>
    <input type="file" hidden multiple accept=".txt,.md,text/plain,text/markdown">
    <ol id="batch-list" tabindex="0"></ol>
    <p role="status" id="batch-summary"></p>
    <progress id="batch-progress"></progress>
    <p role="alert" id="batch-alert"></p>
    <div class="actions"><button type="button" id="batch-back"></button><button type="button" id="batch-next" class="primary"></button></div>`;
  document.body.append(dialog);
  const find = selector => dialog.querySelector(selector);
  const launch = wrapping.querySelector('#batch-open');
  const back = find('#batch-back'), next = find('#batch-next'), picker = find('input');
  const t = key => strings[document.documentElement.lang.startsWith('zh') ? 'zh' : 'en'][key];
  const endpoint = '/api/v1/imports';
  let draft, receipt, timer, issue, busy = false, confirming = false, version = 0;
  const active = () => ['pending', 'paused'].includes(receipt?.state);
  function render() {
    const stage = receipt?.state;
    launch.classList.toggle('in-progress', Boolean(active()));
    launch.querySelector('span').textContent = active() ? receipt.saved + '/' + receipt.total : t('open');
    launch.setAttribute('aria-label', active() ? t(stage) + ' ' + receipt.saved + '/' + receipt.total : t('open'));
    find('#batch-title').textContent = t(confirming ? 'confirm' : stage || (draft ? 'review' : 'title'));
    find('#batch-close').setAttribute('aria-label', t('close'));
    find('#batch-caption').textContent = t(confirming ? 'stopping' : stage === 'pending' ? 'progress'
      : stage === 'paused' ? 'advice' : receipt ? 'ready' : draft ? 'preview' : 'help');
    const choose = find('#batch-choose');
    choose.hidden = !!receipt;
    choose.disabled = busy;
    choose.querySelector('span').textContent = t('choose');
    choose.querySelector('small').textContent = t('limits');
    const list = find('#batch-list');
    list.hidden = !draft;
    list.replaceChildren(...(draft?.notes || []).map(note => {
      const row = document.createElement('li');
      row.textContent = note.title;
      return row;
    }));
    const summary = find('#batch-summary');
    summary.textContent = receipt ? t('saved').replace('{saved}', receipt.saved).replace('{total}', receipt.total) : '';
    const progress = find('progress');
    progress.hidden = !receipt;
    if (receipt) {
      progress.max = receipt.total;
      progress.value = receipt.saved;
      progress.setAttribute('aria-label', summary.textContent);
    }
    find('#batch-alert').textContent = issue ? t(issue) : '';
    back.disabled = next.disabled = busy;
    back.textContent = t(confirming ? 'cancel' : active() ? 'stop' : 'close');
    const action = busy ? 'busy' : confirming ? 'stop' : issue === 'problem' && !draft ? 'offline'
      : stage === 'paused' ? 'resume' : receipt ? (active() ? '' : 'more') : draft ? (issue ? 'retry' : 'save') : '';
    next.hidden = !action;
    next.textContent = action ? t(action) : '';
    next.classList.toggle('destructive', confirming);
  }
  // Generate a UUID even on browsers where crypto.randomUUID is unavailable.
  function requestId() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join('-');
  }
  function update(result) {
    const previous = receipt;
    draft = issue = null;
    receipt = result;
    if (!active()) confirming = false;
    if (receipt && (previous?.saved !== receipt.saved || previous?.state !== receipt.state)) {
      if (receipt.saved && receipt.state !== 'pending') loadNotes();
    }
    if (receipt?.state === 'pending') timer = setTimeout(() => sync(), document.hidden ? 5000 : 1100);
  }
  async function sync(action = 'read') {
    const own = ++version;
    clearTimeout(timer);
    busy = action !== 'read';
    if (busy) render();
    const lookup = !receipt && action === 'read';
    const url = endpoint + '/' + (receipt?.requestId || 'latest');
    const read = uri => fetch(uri, {cache: 'no-store', signal: AbortSignal.timeout(10000)});
    try {
      let response;
      if (action === 'save') response = await write(endpoint, 'POST', draft, 30000);
      else if (action === 'stop') response = await write(url, 'DELETE');
      else if (action === 'resume') response = await write(url + '/retry', 'POST');
      else response = await read(url);
      if (own !== version) return;
      if (response.status === 401) return location.reload();
      const conflict = response.status === 409;
      if (conflict) response = await read(endpoint + '/latest');
      if (!response.ok) throw new Error();
      const value = response.status === 204 ? null : await response.json();
      if (own !== version) return;
      update(lookup && ['complete','stopped'].includes(value?.state) ? null : value);
      if (conflict) issue = 'conflict';
    } catch {
      if (own === version) issue = 'problem';
    } finally {
      if (own === version) {
        busy = false;
        render();
      }
    }
  }
  picker.onchange = async () => {
    const files = Array.from(picker.files);
    picker.value = '';
    if (!files.length) return;
    const own = ++version;
    busy = true;
    draft = issue = null;
    render();
    try {
      if (files.length > 50) throw new Error();
      const notes = [];
      for (const f of files) {
        if (f.size > 50000 || !/\.(txt|md)$/i.test(f.name)) throw new Error();
        const title = f.name.replace(/\.[^.]+$/, '').trim();
        const content = new TextDecoder('utf-8', {fatal: true}).decode(await f.arrayBuffer()).replace(/\r\n?/g, '\n');
        if (!title || title.length > 120 || content.includes('\0') || !content.trim() || content.length > 10000) throw new Error();
        notes.push({title, content});
      }
      if (own === version) draft = {requestId: requestId(), notes};
    } catch {
      if (own === version) issue = 'invalid';
    } finally {
      if (own === version) { busy = false; render(); }
    }
  };
  find('#batch-choose').onclick = () => picker.click();
  launch.onclick = () => {
    render();
    dialog.showModal();
    if (!draft && !busy) sync();
  };
  find('#batch-close').onclick = () => dialog.close();
  dialog.onclose = () => {
    confirming = false;
    if (!busy && issue !== 'problem') {
      draft = null;
      if (!active()) receipt = null;
    }
  };
  back.onclick = () => {
    if (!active()) return dialog.close();
    confirming = !confirming;
    render();
  };
  next.onclick = () => {
    if (confirming) return sync('stop');
    if (draft) return sync('save');
    if (issue === 'problem') return sync();
    if (receipt?.state === 'paused') return sync('resume');
    update(null);
    render();
  };
  document.addEventListener('memora:language', render);
  document.addEventListener('memora:signed-in', () => sync());
  render();
})();
