// Corrections belong to the current account. Answer history lives only in this tab.
function mountFeedback({turns, render, openNote, clearAnswers}) {
  const base = '/api/v1/assistant/feedback';
  const copy = {
    en: {
      history: 'My feedback', helpful: 'Helpful', incorrect: 'Incorrect', correct: 'Correct answer',
      edit: 'Edit', editCorrection: 'Edit correction', saved: 'Correction saved for future questions.',
      deleted: 'Feedback removed.', voted: 'Feedback saved.', corrected: 'Your correction',
      mismatch: 'Not a match', skipped: 'Match dismissed. Ask again to see the answer without this correction.',
      applied: 'Using your correction', match: 'Matched question', sources: 'Supporting notes',
      help: 'Add a corrected answer or select notes. Memora can use this feedback when you ask a similar question.',
      answer: 'Your answer', placeholder: 'What should the answer say?', reason: 'Add context',
      reasonHint: 'What was missing or misunderstood?', find: 'Find a note to add',
      add: 'Add', remove: 'Remove', preview: 'Open note', noNotes: 'No matching notes.',
      noSources: 'No notes selected.', allAdded: 'All matches selected.', search: 'Search your collection',
      save: 'Save correction', flag: 'Only mark incorrect', discard: 'Cancel', delete: 'Delete',
      confirm: 'Delete feedback?', empty: 'No saved feedback yet.', max: 'Select up to 100 notes.',
      intro: 'Only you can see this feedback. Deleting it leaves the original notes untouched.',
      emptyHint: 'To save a correction, add an answer or a supporting note.',
      more: 'Showing up to 50 notes. Type more to narrow the search.',
      stale: 'Sources have changed. Review them and save again before reusing this correction.',
      revised: 'This correction has changed. Ask again for the latest answer.',
      removed: 'This correction was deleted. Ask again for a fresh answer.',
      conflict: 'A note or correction changed. Reopen My feedback to review it or ask again to refresh the sources.',
      missing: 'This entry is no longer available. Reopen My feedback to refresh.',
      problem: 'Unable to save changes. Please try again.', loading: 'Loading…', saving: 'Saving…',
      refresh: 'Try again', unavailable: 'Could not load feedback.', failed: 'Could not load notes.',
      rejected: 'Excluded notes', restore: 'Restore', invalid: 'Check the answer, context and selected notes.',
      correction: 'Correction', later: 'Try again in a moment.', close: 'Close'
    },
    zh: {
      history: '我的反馈', helpful: '有帮助', incorrect: '不准确', correct: '纠正回答',
      edit: '编辑', editCorrection: '编辑纠正内容', saved: '已保存，下次提问时可参考这条纠正。',
      deleted: '已删除反馈。', voted: '已收到反馈。', corrected: '你的纠正',
      mismatch: '不是同一问题', skipped: '已取消匹配。再次提问时不会引用这条纠正。',
      applied: '参考了你的纠正', match: '匹配的问题', sources: '支持回答的笔记',
      help: '写下正确答案或选择相关笔记。下次问到类似问题时，Memora 可以参考这条纠正。',
      answer: '你的答案', placeholder: '应该怎样回答？', reason: '补充说明',
      reasonHint: '之前的回答遗漏或误解了什么？', find: '添加笔记',
      add: '添加', remove: '移除', preview: '打开笔记', noNotes: '没有找到匹配的笔记。',
      noSources: '尚未选择笔记。', allAdded: '匹配的笔记均已选中。', search: '搜索收藏中的笔记',
      save: '保存纠正', flag: '仅标记为不准确', discard: '取消', delete: '删除',
      confirm: '确定删除反馈吗？', empty: '还没有反馈。', max: '最多选择 100 条笔记。',
      intro: '只有你能查看这些反馈。删除反馈不会影响原始笔记。',
      emptyHint: '请填写答案或选择至少一条相关笔记。',
      more: '最多显示 50 条笔记，输入更多文字可缩小搜索范围。',
      stale: '来源已变更。请核对笔记并重新保存，之后才能再次使用这条纠正。',
      revised: '纠正内容已更新，重新提问即可查看最新答案。',
      removed: '这条纠正已删除，重新提问即可查看最新答案。',
      conflict: '笔记或纠正内容已变更。请重新打开“我的反馈”检查记录，或再次提问刷新来源。',
      missing: '这条反馈已不存在。请重新打开“我的反馈”刷新列表。',
      problem: '保存失败，请重试。', loading: '正在加载…', saving: '正在保存…',
      refresh: '重试', unavailable: '无法加载反馈。', failed: '无法加载笔记。',
      rejected: '已排除的笔记', restore: '恢复', invalid: '请检查答案、说明和所选笔记。',
      correction: '纠正', later: '请稍后重试。', close: '关闭'
    }
  };
  const t = key => copy[language][key];
  const icons = {
    history: 'M3 12a9 9 0 1 0 2-5.7L3 9m0-5v5h5M12 7v5l3.5 2',
    helpful: 'M6 10H3v11h3zm0 0 5-7c.6-1 3-.5 3 1.5L13 9h5.7a2 2 0 0 1 2 2.4l-1.5 7a3 3 0 0 1-3 2.6H6',
    incorrect: 'M6 14H3V3h3zm0 0 5 7c.6 1 3 .5 3-1.5L13 15h5.7a2 2 0 0 0 2-2.4l-1.5-7A3 3 0 0 0 16.2 3H6',
    edit: 'M4 16 16 4a3 3 0 0 1 4 4L8 20l-5 1zm10-10 4 4',
    close: 'm6 6 12 12M18 6 6 18', add: 'M5 12h14M12 5v14',
    check: 'm4 12 5 5L20 6', open: 'M7 17 17 7M7 7h10v10'
  };
  function icon(key) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', icons[key]);
    svg.append(path);
    return svg;
  }
  function node(tag, name, value = '') {
    const item = element(tag, value);
    item.className = 'feedback-' + name;
    return item;
  }
  function action(name, label, onClick, symbol) {
    const button = node('button', name, label);
    button.type = 'button';
    button.onclick = onClick;
    if (symbol) button.prepend(icon(symbol));
    return button;
  }
  function status() {
    const line = node('p', 'status');
    line.setAttribute('role', 'status');
    return line;
  }

  const tools = node('div', 'tools');
  const history = action('history', '', showHistory);
  history.id = 'feedback-history';
  clearAnswers.before(tools);
  tools.append(history, clearAnswers);
  function translate() {
    history.replaceChildren(icon('history'), t('history'));
  }
  translate();

  // Keep the editor outside the streamed answer tree, which is replaced during updates.
  const dialog = node('dialog', 'dialog');
  dialog.id = 'feedback-dialog';
  dialog.setAttribute('aria-labelledby', 'feedback-title');
  document.body.append(dialog);
  const title = node('h2', 'title');
  title.id = 'feedback-title';
  const close = action('close', '', () => dialog.close(), 'close');
  close.id = 'feedback-close';
  const heading = node('div', 'heading');
  heading.append(title, close);
  const body = node('div', 'body');
  const message = status();
  const footer = node('div', 'footer');
  dialog.append(heading, body, message, footer);
  let version = 0;
  let busy = false;

  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  dialog.onclose = () => {
    version++;
    body.replaceChildren();
    footer.replaceChildren();
  };
  function begin(label) {
    title.textContent = t(label);
    close.setAttribute('aria-label', t('close'));
    body.replaceChildren();
    message.textContent = '';
    footer.replaceChildren();
    if (!dialog.open) dialog.showModal();
    close.focus({preventScroll: true});
    body.scrollTop = 0;
    return ++version;
  }

  async function read(url) {
    const response = await fetch(url, {cache: 'no-store', signal: AbortSignal.timeout(10000)});
    if (response.status === 401 || response.status === 403) location.reload();
    if (!response.ok) throw new Error();
    return response.json();
  }

  async function send(method, id, payload, revision) {
    let url = id ? base + '/' + encodeURIComponent(id) : base;
    if (method === 'DELETE') url += '?revision=' + encodeURIComponent(revision);
    const response = await write(url, method, payload, payload?.kind === 'correction' ? 180000 : 10000);
    if (!response.ok) throw new Error(({400: 'invalid', 404: 'missing', 409: 'conflict', 429: 'later'})[response.status] || 'problem');
    return method === 'DELETE' ? null : response.json();
  }
  function errorText(error) {
    return t(Object.hasOwn(copy.en, error.message) ? error.message : 'problem');
  }

  async function persist(operation, onSuccess) {
    if (busy) return;
    busy = true;
    close.disabled = body.inert = footer.inert = true;
    message.textContent = t('saving');
    try {
      const result = await operation();
      message.textContent = '';
      onSuccess(result);
    } catch (error) {
      message.textContent = errorText(error);
    } finally {
      close.disabled = body.inert = footer.inert = false;
      busy = false;
    }
  }

  function updateTurns(record, deleted = false) {
    for (const turn of turns) {
      if (turn.answer.correction?.id === record.id) turn.correctionNotice = deleted ? 'removed' : 'revised';
      if (turn.question === record.question || turn.feedback?.id === record.id) {
        turn.feedback = deleted ? null : record;
        turn.feedbackNotice = deleted ? 'deleted' : record.kind === 'correction' ? 'saved' : 'voted';
      }
    }
    render();
  }

  function showHistory() {
    loadFeedback('history', rows => {
      body.append(node('p', 'hint', t('intro')));
      if (!rows.length) body.append(node('p', 'empty', t('empty')));
      for (const record of rows) {
        const item = node('div', 'record');
        const header = node('div', 'meta');
        const when = new Date(record.updatedAt).toLocaleDateString(language, {dateStyle: 'medium'});
        header.append(node('span', 'kind', t(record.kind)), node('time', 'time', when));
        item.append(header, node('h3', 'question', record.question));
        if (record.answer) item.append(node('p', 'written', record.answer));
        if (record.kind === 'correction' && record.stale) item.append(node('p', 'notice', t('stale')));
        const row = node('div', 'controls');
        function controls() {
          row.replaceChildren(action('edit', t('edit'), () => edit(record), 'edit'),
            action('delete', t('delete'), () => {
              const remove = action('confirm', t('confirm'), () =>
                persist(() => send('DELETE', record.id, undefined, record.revision), () => {
                  updateTurns(record, true);
                  showHistory();
                }));
              row.replaceChildren(remove, action('discard', t('discard'), controls));
              remove.focus();
            }));
        }
        controls();
        item.append(row);
        body.append(item);
      }
    });
  }

  async function loadFeedback(label, onSuccess) {
    const id = begin(label);
    message.textContent = t('loading');
    try {
      const rows = await read(base);
      if (id !== version || !dialog.open) return;
      message.textContent = '';
      onSuccess(rows);
    } catch {
      if (id !== version || !dialog.open) return;
      message.textContent = t('unavailable');
      footer.append(action('refresh', t('refresh'), () => loadFeedback(label, onSuccess)));
    }
  }

  function fromTurn(turn) {
    const sources = new Map(turn.answer.findings.map(({source}) =>
      [source.id, {id: source.id, title: source.title, excerpt: source.quote, revision: turn.answer.sourceVersions?.[source.id]}]));
    return {question: turn.question, sources: [...sources.values()], rejected: []};
  }
  function versions(notes) {
    if (!notes.every(note => Number.isInteger(note.revision))) return undefined;
    return Object.fromEntries(notes.map(note => [note.id, note.revision]));
  }
  function correct(turn, flag) {
    // Use the original question even when a paraphrase matched a prior correction.
    const active = matchedCorrection(turn);
    loadFeedback('correct', rows => {
      const previous = rows.find(row => active ? row.id === active.id : row.question === turn.question);
      if (previous?.kind === 'correction') {
        // A newer finding may need to be excluded even if it was not in the original correction.
        const known = new Set([...previous.sources, ...previous.rejected].map(note => note.id));
        const additional = active && !previous.stale && !turn.correctionNotice
          ? fromTurn(turn).sources.filter(note => !known.has(note.id)) : [];
        edit({...previous, sources: [...previous.sources, ...additional]});
      } else {
        edit({...fromTurn(turn), id: previous?.id, revision: previous?.revision}, flag);
      }
    });
  }

  function edit(record, flag = false) {
    const id = begin(record.id ? 'editCorrection' : 'correct');
    const sources = new Map(record.sources.map(note => [note.id, note]));
    const excluded = new Map(record.rejected.map(note => [note.id, note]));
    const question = node('p', 'prompt', record.question);
    body.append(question, node('p', record.stale ? 'notice' : 'hint', t(record.stale ? 'stale' : 'help')));
    const answer = node('textarea', 'field');
    answer.id = 'feedback-answer';
    answer.rows = 2;
    answer.maxLength = 2000;
    answer.placeholder = t('placeholder');
    answer.value = record.answer || '';
    const answerLabel = node('label', 'label', t('answer'));
    answerLabel.htmlFor = answer.id;
    const selected = node('div', 'sources');
    selected.id = 'feedback-sources';
    const removed = node('div', 'excluded');
    const search = node('input', 'field');
    search.id = 'feedback-search';
    search.type = 'search';
    search.placeholder = t('search');
    search.autocomplete = 'off';
    search.maxLength = 100;
    const find = node('label', 'label', t('find'));
    find.htmlFor = search.id;
    const results = node('div', 'suggestions');
    results.id = 'feedback-suggestions';
    const more = node('details', 'more');
    more.id = 'feedback-more';
    const reason = node('textarea', 'field');
    reason.id = 'feedback-reason';
    reason.setAttribute('aria-label', t('reason'));
    reason.rows = 2;
    reason.maxLength = 1000;
    reason.placeholder = t('reasonHint');
    reason.value = record.reason || '';
    more.open = Boolean(record.reason);
    more.append(element('summary', t('reason')), reason);
    body.append(answerLabel, answer, node('h3', 'label', t('sources')), selected, removed, find, search, results, more);

    let options = [];
    let sequence = 0;
    let timer;
    function pick(note, add) {
      if (sources.size >= 100 && add) { message.textContent = t('max'); return; }
      message.textContent = '';
      if (add) {
        sources.set(note.id, note);
        excluded.delete(note.id);
      } else {
        sources.delete(note.id);
        if (record.sources.some(n => n.id === note.id) || record.rejected.some(n => n.id === note.id)) {
          excluded.set(note.id, note);
        }
      }
      display();
      suggestions();
      search.focus({preventScroll: true});
    }
    function option(note, mode) {
      const line = node('div', 'option');
      const label = action('preview', '', () => openNote(note.id));
      label.title = t('preview');
      label.append(element('strong', note.title), icon('open'));
      if (note.excerpt) label.append(element('small', note.excerpt));
      const toggle = action(mode, t(mode), () => pick(note, mode !== 'remove'), mode === 'remove' ? 'close' : 'add');
      toggle.setAttribute('aria-label', t(mode) + ' ' + note.title);
      line.append(label, toggle);
      return line;
    }
    function display() {
      selected.replaceChildren(...Array.from(sources.values(), note => option(note, 'remove')));
      if (!sources.size) selected.append(node('p', 'hint', t('noSources')));
      removed.replaceChildren();
      if (excluded.size) {
        removed.append(node('h3', 'label', t('rejected')), ...Array.from(excluded.values(), note => option(note, 'restore')));
      }
    }
    function suggestions() {
      const items = options.filter(note => !sources.has(note.id));
      results.replaceChildren(...items.map(note => option(note, 'add')));
      if (!items.length) results.append(node('p', 'hint', t(options.length ? 'allAdded' : 'noNotes')));
      if (options.length === 50) results.append(node('p', 'hint', t('more')));
    }
    async function lookup() {
      const token = ++sequence;
      results.replaceChildren(node('p', 'hint', t('loading')));
      try {
        const notes = await read(base + '/notes?q=' + encodeURIComponent(search.value.trim()));
        if (id !== version || token !== sequence) return;
        options = notes;
        suggestions();
      } catch {
        if (id === version && token === sequence) results.replaceChildren(node('p', 'hint', t('failed')), action('refresh', t('refresh'), lookup));
      }
    }
    search.oninput = () => {
      sequence++;
      clearTimeout(timer);
      timer = setTimeout(() => { if (id === version) lookup(); }, 180);
    };
    search.onfocus = () => { if (!sequence) lookup(); };
    display();
    const save = action('save', t('save'), () => {
      if (!answer.value.trim() && !sources.size) { message.textContent = t('emptyHint'); answer.focus(); return; }
      submit('correction');
    });
    save.id = 'feedback-save';
    function submit(kind) {
      const payload = {question: record.question, kind, revision: record.revision,
        sourceVersions: versions([...sources.values(), ...excluded.values()]),
        answer: kind === 'correction' ? answer.value.trim() : '',
        reason: reason.value.trim(), sourceIds: [...sources.keys()], rejectedIds: [...excluded.keys()]};
      if (kind === 'incorrect') {
        payload.sourceVersions = versions(record.sources);
        payload.sourceIds = [];
        payload.rejectedIds = record.sources.map(note => note.id);
      }
      persist(() => send(record.id ? 'PUT' : 'POST', record.id, payload), result => {
        dialog.close();
        updateTurns(result);
      });
    }
    if (flag) {
      const reject = action('flag', t('flag'), () => submit('incorrect'));
      reject.id = 'feedback-flag';
      footer.append(reject);
    } else footer.append(action('discard', t('discard'), () => dialog.close()));
    footer.append(save);
  }

  function provenance(card, turn) {
    const correction = turn.answer.correction;
    if (!correction) return;
    const panel = node('div', 'provenance');
    const label = node('strong', 'attribution', t(correction.answer ? 'corrected' : 'applied'));
    label.prepend(icon('edit'));
    panel.append(label);
    if (correction.answer) panel.append(node('p', 'written', correction.answer));
    if (correction.question !== turn.question) panel.append(node('p', 'hint', t('match') + ' · ' + correction.question));
    if (turn.correctionNotice) panel.append(node('p', 'notice', t(turn.correctionNotice)));
    card.append(panel);
  }

  function matchedCorrection(turn) {
    const match = turn.answer.correction;
    if (turn.correctionNotice === 'removed') return null;
    // The user can reject a paraphrase match without changing the original question.
    if (match && match.question !== turn.question && turn.feedback) return null;
    return match;
  }

  function actions(card, turn) {
    const row = node('div', 'actions');
    const hint = status();
    const matched = matchedCorrection(turn);
    const applied = matched || turn.feedback?.kind === 'correction';
    async function vote(kind) {
      turn.voting = true;
      for (const control of row.children) control.disabled = true;
      try {
        const record = fromTurn(turn);
        const key = kind === 'helpful' ? 'sourceIds' : 'rejectedIds';
        const result = await send('POST', null, {question: record.question, kind,
          [key]: record.sources.map(n => n.id), sourceVersions: versions(record.sources)});
        turn.voting = false;
        updateTurns(result);
      } catch (error) {
        hint.textContent = errorText(error);
      } finally {
        turn.voting = false;
        for (const control of row.children) control.disabled = false;
      }
    }
    if (matched && matched.question !== turn.question) {
      row.append(action('mismatch', t('mismatch'), () => vote('incorrect'), 'close'));
    } else if (!applied) {
      const helpful = action('helpful', t('helpful'), () => vote('helpful'), 'helpful');
      const incorrect = action('incorrect', t('incorrect'), () => correct(turn, true), 'incorrect');
      helpful.setAttribute('aria-pressed', String(turn.feedback?.kind === 'helpful'));
      incorrect.setAttribute('aria-pressed', String(turn.feedback?.kind === 'incorrect'));
      row.append(helpful, incorrect);
    }
    const editButton = action('edit', t(applied ? 'editCorrection' : 'correct'), () => correct(turn, false), 'edit');
    row.append(editButton);
    for (const control of row.children) control.disabled = Boolean(turn.voting);
    if (turn.feedbackNotice) hint.textContent = t(turn.feedbackNotice);
    if (turn.answer.correction && !matched && turn.feedback?.kind === 'incorrect') hint.textContent = t('skipped');
    card.append(row, hint);
  }
  return {actions, provenance, translate};
}
