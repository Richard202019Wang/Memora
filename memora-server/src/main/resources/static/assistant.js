// The deferred script shares Memora's session, localization and safe DOM helpers.
document.addEventListener('DOMContentLoaded', () => {
  const form = document.querySelector('#ask-form');
  const history = document.querySelector('#ask-history');
  const dialog = document.querySelector('#source-dialog');
  const status = document.querySelector('#ask-status');
  const button = form.querySelector('button');
  const turns = [];
  const clearAnswers = document.querySelector('#clear-answers');
  clearAnswers.onclick = () => {
    turns.length = 0;
    state = '';
    render();
    questionField.focus();
  };
  let pending = null;
  let candidates = [];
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
    status.textContent = state ? text(state) : '';
    for (const candidate of candidates) {
      const link = element('button', candidate.title);
      link.type = 'button';
      link.onclick = () => openNote(candidate.id);
      status.append(' ', link);
    }
    const visible = (pending?.answer.findings.length || pending?.draft) ? [pending, ...turns] : turns;
    history.replaceChildren(...visible.map(turn => {
      const card = element('article', '');
      card.append(element('h2', turn.question));
      if (['insufficient', 'photoPending'].includes(turn.answer.status)) {
        card.append(element('p', text(turn.answer.status)));
      }
      for (const finding of turn.answer.findings) {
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
        group.append(element('p', answerText), source);
        card.append(group);
      }
      if (turn.draft) card.append(element('p', turn.draft));
      return card;
    }));
  }

  let openRequest = 0;
  async function openNote(id) {
    const request = ++openRequest;
    const image = dialog.querySelector("#source-image");
    image.replaceChildren();
    dialog.querySelector('h2').textContent = '';
    dialog.querySelector('p').textContent = text('loading');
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
      if (request === openRequest) dialog.querySelector('p').textContent = text('sourceMissing');
    }
  }

  document.querySelector('#language').addEventListener('click', render);
  form.onsubmit = async event => {
    event.preventDefault();
    const question = form.elements.question.value.trim();
    if (!question || button.disabled) return;
    const choice = document.querySelector('#answer-language').value;
    const lang = choice === 'auto' ? (/\p{Script=Han}/u.test(question) ? 'zh' : 'en') : choice;
    button.disabled = true;
    state = 'thinking';
    render();
    try {
      let result;
      do {
        const response = await fetch('/api/v1/assistant/stream', {
          method: 'POST', headers: {'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrfToken},
          body: JSON.stringify({question, language: lang}), signal: AbortSignal.timeout(180000)
        });
        if ([401, 403].includes(response.status)) return location.reload();
        if (!response.ok) {
          state = response.status === 429 ? 'aiBusy' : 'aiUnavailable';
          return;
        }
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = '';
        result = null;
        pending = {question, language: lang, answer: {findings: []}};
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          buffer += part.value;
          let newline;
          while ((newline = buffer.indexOf('\n')) >= 0) {
            const message = JSON.parse(buffer.slice(0, newline));
            buffer = buffer.slice(newline + 1);
            if (message.event === 'result') result = message.data;
            if (message.event === 'error') { state = message.data === 429 ? 'aiBusy' : 'aiUnavailable'; return; }
            if (message.event === 'sources') { candidates = message.data; state = 'readingSources'; render(); }
            if (message.event === 'draft') { pending.draft = message.data; render(); }
            if (message.event === 'finding') { pending.answer.findings.push(message.data); render(); }
          }
        }
        if (!result) throw new Error('Incomplete answer');
        if (result.status === 'indexing') {
          state = 'indexing';
          render();
          if (location.hash !== '#ask') { state = ''; return; }
        }
      } while (result.status === 'indexing');
      turns.unshift({question, language: lang, answer: result});
      if (turns.length > 10) turns.pop();
      if (questionField.value.trim() === question) questionField.value = '';
      state = '';
    } catch (error) {
      state = error.name === 'TimeoutError' ? 'askTimeout' : 'aiUnavailable';
    } finally {
      pending = null;
      candidates = [];
      button.disabled = false;
      render();
    }
  };
});
