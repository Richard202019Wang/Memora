// The deferred script shares Memora's session, localization and safe DOM helpers.
document.addEventListener('DOMContentLoaded', () => {
  const form = document.querySelector('#ask-form');
  const history = document.querySelector('#ask-history');
  const dialog = document.querySelector('#source-dialog');
  const status = document.querySelector('#ask-status');
  const button = form.querySelector('[type=submit]');
  const stop = form.querySelector('#stop-search');
  const turns = [];
  const clearAnswers = document.querySelector('#clear-answers');
  const corrections = mountFeedback({turns, render, openNote, clearAnswers});
  clearAnswers.onclick = () => {
    turns.length = 0;
    state = '';
    render();
    questionField.focus();
  };
  let pending = null;
  let state = '';
  const questionField = form.elements.question;
  const ideas = document.querySelector('#question-ideas');
  for (const idea of ideas.querySelectorAll('button')) {
    idea.onclick = () => {
      questionField.value = text(idea.dataset.example);
      questionField.focus();
    };
  }

  function render() {
    clearAnswers.hidden = turns.length === 0;
    clearAnswers.disabled = button.disabled;
    ideas.hidden = button.disabled || turns.length > 0;
    form.setAttribute('aria-busy', String(button.disabled));
    status.textContent = pending?.reviewed && pending.scanAll ? text('passagesReviewed').replace('{count}', pending.reviewed) : state ? text(state) : '';
    const visible = (pending?.answer.findings.length || pending?.draft || pending?.passage) ? [pending, ...turns] : turns;
    history.replaceChildren(...visible.map(turn => {
      const card = element('article', '');
      card.append(element('h2', turn.question));
      corrections.provenance(card, turn);
      if (['insufficient', 'photoPending', 'multipleNames', 'needSubject'].includes(turn.answer.status)) {
        card.append(element('p', text(turn.answer.status)));
      }
      const findings = turn.passage && !turn.answer.findings.length
        ? [{text: text('checkingPassage'), source: turn.passage}]
        : turn.answer.findings;
      for (const finding of findings) {
        const group = element('section', '');
        const source = element('button', '');
        source.className = 'answer-source';
        const caption = turn.answer.captions?.[finding.source.id];
        const title = caption && finding.source.title === caption.title ? photoTitle(caption) : finding.source.title;
        let quote = finding.source.quote;
        if (caption && quote === caption.photoDescription) quote = photoDescription(caption);
        else if (quote === finding.source.title) quote = title;
        const heading = element('strong', title);
        const action = element('span', text('openSource') + ' ↗');
        action.className = 'source-action';
        source.append(heading, action, element('small', quote));
        source.type = 'button';
        source.onclick = () => openNote(finding.source.id);
        const answerText = caption && finding.text === caption.title ? photoTitle(caption, turn.language) : finding.text;
        if (!turn.answer.correction || (answerText !== quote && answerText !== turn.answer.correction.answer)) {
          group.append(element('p', answerText));
        }
        group.append(source);
        card.append(group);
      }
      if (turn.draft) card.append(element('p', turn.draft));
      if (turn !== pending) corrections.actions(card, turn);
      return card;
    }));
  }

  let openRequest = 0;
  async function openNote(id) {
    const request = ++openRequest;
    const image = dialog.querySelector("#source-image");
    image.replaceChildren();
    dialog.querySelector('h2').textContent = text('loading');
    dialog.querySelector('p').textContent = '';
    dialog.showModal();
    try {
      const response = await fetch('/api/v1/memories/' + encodeURIComponent(id), {cache: 'no-store'});
      if (response.status === 401) return location.reload();
      if (!response.ok) throw new Error();
      const note = await response.json();
      if (request !== openRequest) return;
      if (note.hasImage) image.append(imageView(note));
      dialog.querySelector('h2').textContent = photoTitle(note);
      dialog.querySelector('p').textContent = note.content;
    } catch {
      if (request === openRequest) dialog.querySelector('h2').textContent = text('sourceMissing');
    }
  }

  document.querySelector('#language').addEventListener('click', () => {
    corrections.translate();
    render();
  });
  form.onsubmit = async event => {
    event.preventDefault();
    const question = form.elements.question.value.trim();
    if (!question || button.disabled) return;
    const choice = document.querySelector('#answer-language').value;
    const lang = choice === 'auto' ? (/\p{Script=Han}/u.test(question) ? 'zh' : 'en') : choice;
    const scanAll = form.elements.scanAll.checked;
    const submittedWithButton = document.activeElement === button;
    button.disabled = button.hidden = true;
    stop.hidden = false;
    if (submittedWithButton) stop.focus({preventScroll: true});
    state = 'thinking';
    render();
    const controller = new AbortController();
    let timer, indexingLimit, resume;
    function abort(reason) {
      controller.abort(reason);
      resume?.();
    }
    stop.onclick = () => abort();
    function resetTimeout() {
      clearTimeout(timer);
      timer = setTimeout(() => abort(new DOMException('Timed out', 'TimeoutError')), 180000);
    }
    try {
      let result;
      do {
        resetTimeout();
        const response = await fetch('/api/v1/assistant/stream', {
          method: 'POST', headers: {'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrfToken},
          body: JSON.stringify({question, language: lang, scanAll}), signal: controller.signal
        });
        if ([401, 403].includes(response.status)) return location.reload();
        if (!response.ok) {
          state = response.status === 429 ? 'aiBusy' : 'aiUnavailable';
          return;
        }
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = '';
        result = null;
        pending = {question, language: lang, scanAll, answer: {findings: []}};
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          resetTimeout();
          buffer += part.value;
          let newline;
          while ((newline = buffer.indexOf('\n')) >= 0) {
            const message = JSON.parse(buffer.slice(0, newline));
            buffer = buffer.slice(newline + 1);
            if (message.event === 'result') result = message.data;
            if (message.event === 'error') { state = message.data === 429 ? 'aiBusy' : 'aiUnavailable'; return; }
            if (message.event === 'passage') { pending.passage = message.data; render(); }
            if (message.event === 'reviewed' && scanAll) { pending.reviewed = message.data; render(); }
            if (message.event === 'draft') { pending.draft = message.data; render(); }
            if (message.event === 'finding' && !pending.answer.findings.some(f => f.source.id === message.data.source.id)) { pending.answer.findings.push(message.data); render(); }
          }
        }
        controller.signal.throwIfAborted();
        if (!result) throw new Error('Incomplete answer');
        if (result.status === 'indexing') {
          // Each retry yields data, so the stream idle timeout alone cannot bound this loop.
          indexingLimit ??= setTimeout(() => abort(new DOMException('Indexing', 'TimeoutError')), 60000);
          state = 'indexing';
          render();
          await new Promise(resolve => {
            resume = resolve;
            setTimeout(resolve, 1000);
          });
          resume = null;
          controller.signal.throwIfAborted();
          if (location.hash !== '#ask') { state = ''; return; }
        }
      } while (result.status === 'indexing');
      turns.unshift({question, language: lang, answer: result});
      if (turns.length > 10) turns.pop();
      if (questionField.value.trim() === question) questionField.value = '';
      state = '';
    } catch (error) {
      const reason = controller.signal.reason ?? error;
      if (reason.name === 'AbortError') state = 'searchStopped';
      else if (reason.name === 'TimeoutError') state = indexingLimit ? 'indexWait' : 'askTimeout';
      else state = 'aiUnavailable';
    } finally {
      clearTimeout(timer);
      clearTimeout(indexingLimit);
      pending = null;
      const restoreFocus = document.activeElement === stop;
      stop.onclick = null;
      stop.hidden = true;
      button.disabled = button.hidden = false;
      if (restoreFocus) (state ? questionField : button).focus({preventScroll: true});
      render();
    }
  };
});
