// The board changes presentation only. Search, ownership and pagination stay on the server.
const board = (() => {
  const grid = document.getElementById('notes');
  const notice = document.getElementById('favorite-error');
  const saving = new Set();
  const heart = 'M12 20 4.5 13C-2 6.5 7 0 12 7 17 0 26 6.5 19.5 13Z';
  const mic = 'M9 5a3 3 0 1 1 6 0v7a3 3 0 1 1-6 0ZM5 11a7 7 0 0 0 14 0M12 18v4';
  function icon(path) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const line = document.createElementNS(svg.namespaceURI, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    line.setAttribute('d', path);
    svg.append(line);
    return svg;
  }

  // Reserve the item's real height. The browser fills the shortest column without
  // reordering the DOM, so keyboard and screen-reader order remains newest first.
  function arrange(entries) {
    const gap = parseInt(getComputedStyle(grid).getPropertyValue('--row-space'), 10);
    const masonry = grid.dataset.view === 'grid' && Number.isFinite(gap);
    for (const [tile, height] of entries) {
      tile.style.gridRowEnd = masonry && height ? 'span ' + Math.ceil((height + gap) / 4) : '';
    }
  }
  const sizes = new ResizeObserver(entries => {
    arrange(entries.map(e => [e.target, e.contentRect.height]));
  });
  function layout() {
    // Collect all heights before updating spans to avoid a layout pass per note.
    arrange(Array.from(grid.querySelectorAll('.tile'), tile => [tile, tile.offsetHeight]));
  }
  function reset() {
    sizes.disconnect();
    notice.textContent = '';
  }
  function favorite(note) {
    const toggle = element('button', '');
    toggle.className = 'favorite';
    toggle.type = 'button';
    toggle.dataset.id = note.id;
    toggle.setAttribute('aria-label', text('favoriteLabel') + ' · ' + photoTitle(note));
    toggle.setAttribute('aria-pressed', String(Boolean(note.favorite)));
    toggle.disabled = saving.has(note.id);
    toggle.append(icon(heart));
    toggle.onclick = async () => {
      if (saving.has(note.id)) return;
      const next = !note.favorite;
      saving.add(note.id);
      toggle.disabled = true;
      notice.textContent = '';
      try {
        const result = await write(endpoint + '/' + note.id + '/favorite', 'PUT', {favorite: next});
        if (!result.ok) throw new Error();
        note.favorite = next;
        // A photo poll or language change may have replaced the card while saving.
        const live = records.find(item => item.id === note.id);
        if (live) live.favorite = next;
        const control = grid.querySelector('.favorite[data-id="' + note.id + '"]');
        if (control) control.setAttribute('aria-pressed', String(next));
        if (typeFilter === 'favorites' || grid.hasAttribute('aria-busy')) await loadNotes('poll');
      } catch {
        notice.textContent = text('favoriteError');
      } finally {
        saving.delete(note.id);
        const control = grid.querySelector('.favorite[data-id="' + note.id + '"]');
        if (control) control.disabled = false;
      }
    };
    return toggle;
  }

  function preview(content) {
    const excerpt = element('span', '');
    excerpt.className = 'text-excerpt';
    const lines = content.split('\n').filter(line => line.trim());
    const tasks = lines.map(line => line.match(/^\s*[-*] \[([ xX])\]\s+(.+)$/));
    if (tasks.length && tasks.every(Boolean)) {
      excerpt.classList.add('tasks');
      for (const [, checked, label] of tasks.slice(0, 5)) {
        const item = element('span', label);
        item.className = checked === ' ' ? 'todo' : 'done';
        excerpt.append(item);
      }
    } else excerpt.textContent = content.slice(0, 350);
    return excerpt;
  }

  function tile(note, format) {
    const frame = element('div', '');
    frame.className = 'tile';
    const card = element('button', '');
    card.type = 'button';
    card.className = 'collection-card';
    const title = element('strong', photoTitle(note));
    const time = element('time', format.format(new Date(note.createdAt)));
    time.dateTime = note.createdAt;
    const content = note.content.trim();
    function showText() {
      card.className = 'collection-card text-note';
      card.replaceChildren();
      const excerpt = preview(content);
      if (note.voice) {
        card.classList.add('voice');
        const label = element('span', text('voiceFilter'));
        label.className = 'voice-label';
        label.prepend(icon(mic));
        card.append(label);
      } else if (excerpt.classList.contains('tasks')) {
        card.classList.add('checklist');
      } else {
        card.dataset.paper = String(note.id % 4);
        if (content.length < 85) card.classList.add('short');
      }
      card.append(title, excerpt, time);
    }
    if (note.hasImage) {
      const cover = element('span', '');
      cover.className = note.recognizedText ? 'card-cover document-cover' : 'card-cover';
      const img = new Image();
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.onerror = showText;
      img.src = endpoint + '/' + note.id + '/image';
      cover.append(img);
      card.classList.add('photo-card');
      const caption = element('span', '');
      caption.className = 'photo-caption';
      const meta = element('span', '');
      meta.className = 'photo-meta';
      meta.append(time);
      const pending = note.analysisStatus !== 'ready' && ['Photo', '照片'].includes(note.title);
      if (!pending) caption.append(title);
      if (note.analysisStatus === 'pending' || note.analysisStatus === 'failed') meta.append(photoStatus(note));
      caption.append(meta);
      card.append(cover, caption);
    } else showText();
    card.onclick = () => openReader(note);
    frame.append(card, favorite(note));
    sizes.observe(frame);
    return frame;
  }
  function show(items) {
    const format = new Intl.DateTimeFormat(document.documentElement.lang, {dateStyle:'medium'});
    grid.replaceChildren(...items.map(note => tile(note, format)));
    layout();
  }
  return {reset, show, layout};
})();
