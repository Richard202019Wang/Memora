// The deferred script shares Memora's session, localization and safe DOM helpers.
document.addEventListener('DOMContentLoaded', () => {
  const form = document.querySelector('#ask-form');
  const history = document.querySelector('#ask-history');
  const dialog = document.querySelector('#source-dialog');
  const status = document.querySelector('#ask-status');
  const button = form.querySelector('button');
  const turns = [];
  let state = '';

  function render() {
    status.textContent = state ? text(state) : '';
    history.replaceChildren(...turns.map(turn => {
      const card = element('article', '');
      card.append(element('h2', turn.question));
      if (turn.answer.status === 'insufficient') {
        card.append(element('p', text('insufficient')));
      }
      for (const finding of turn.answer.findings) {
        const group = element('section', '');
        const source = element('button', text('openSource') + ' · ' + finding.source.title);
        source.type = 'button';
        source.onclick = () => openNote(finding.source.id);
        group.append(element('p', finding.text), element('blockquote', finding.source.quote), source);
        card.append(group);
      }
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
      dialog.querySelector('h2').textContent = note.title;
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
        const response = await fetch('/api/v1/assistant', {
          method: 'POST', headers: {'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrfToken},
          body: JSON.stringify({question, language: lang}), signal: AbortSignal.timeout(180000)
        });
        if ([401, 403].includes(response.status)) return location.reload();
        if (!response.ok) {
          state = response.status === 429 ? 'aiBusy' : 'aiUnavailable';
          return;
        }
        result = await response.json();
        if (result.status === 'indexing') {
          state = 'indexing';
          render();
          if (location.hash !== '#ask') { state = ''; return; }
        }
      } while (result.status === 'indexing');
      turns.unshift({question, answer: result});
      if (turns.length > 10) turns.pop();
      form.elements.question.value = '';
      state = '';
    } catch (error) {
      state = error.name === 'TimeoutError' ? 'askTimeout' : 'aiUnavailable';
    } finally {
      button.disabled = false;
      render();
    }
  };
});
