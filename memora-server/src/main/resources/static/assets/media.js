// Imports produce an editable draft. Closing a preview discards it and releases the microphone.
(() => {
  const words = {
    en: {
      text: 'Text', textHelp: 'Import text or Markdown', link: 'Link', pdf: 'PDF', voice: 'Voice',
      linkTitle: 'Save a link', pdfTitle: 'Read a PDF', voiceTitle: 'Voice note',
      linkHelp: 'Enter an http or https address. Memora saves the URL without visiting the page.',
      pdfHelp: 'Choose a PDF with selectable text. Your Mac extracts up to 30 pages and 10,000 characters. Only the text is saved.',
      voiceHelp: 'Record or choose up to 90 seconds of audio. Your Mac transcribes it locally. Only the transcript is saved.',
      unavailable: 'This importer needs local tools on your Mac. Run scripts/media-setup.sh, then reopen this panel.',
      noMic: 'Microphone unavailable. Check permission or choose a recording instead.',
      invalidLink: 'Enter an http or https link without a username or password.',
      invalidPdf: 'Choose an unlocked PDF with selectable text. For scans, attach a screenshot instead.',
      invalidVoice: 'Try a recording with clear speech in a format your browser plays.',
      limitPdf: 'Choose a PDF up to 10 MB, 30 pages and 10,000 characters.',
      limitVoice: 'Choose audio up to 10 MB and 90 seconds.',
      busy: 'Another import is in progress. Try again in a moment.',
      problem: 'Could not reach the importer. Check the connection and try again.',
      record: 'Record', stop: 'Stop', audio: 'Choose audio', file: 'Choose PDF', cancel: 'Cancel',
      working: 'Preparing a preview…', transcribe: 'Transcribe', add: 'Use link', address: 'Web address'
    },
    zh: {
      text: '文本', textHelp: '导入文本或 Markdown', link: '链接', pdf: 'PDF', voice: '语音',
      linkTitle: '收藏链接', pdfTitle: '读取 PDF', voiceTitle: '语音笔记',
      linkHelp: '输入 http 或 https 网址。Memora 只保存链接，不会访问网页。',
      pdfHelp: '请选择可复制文字的 PDF。Mac 会在本地提取内容，最多 30 页、10,000 个字符。只保存提取的文字。',
      voiceHelp: '录音或选择最长 90 秒的音频。Mac 会在本地转写，只保存文字。',
      unavailable: '请先在 Mac 上运行 scripts/media-setup.sh 安装本地工具，然后重新打开此窗口。',
      noMic: '麦克风不可用。请检查权限或选择已有录音。',
      invalidLink: '请输入不含用户名和密码的 http 或 https 网址。',
      invalidPdf: '请选择未加密且可复制文字的 PDF。扫描件可截屏后作为图片上传。',
      invalidVoice: '请选择浏览器可播放且语音清晰的录音。',
      limitPdf: 'PDF 最多 10 MB、30 页、10,000 个字符。',
      limitVoice: '音频最多 10 MB，最长 90 秒。',
      busy: '另一份文件正在处理，请稍后再试。', problem: '无法连接导入服务，请检查网络后重试。',
      record: '开始录音', stop: '结束录音', audio: '选择音频', file: '选择 PDF', cancel: '取消',
      working: '正在生成预览…', transcribe: '转写', add: '使用链接', address: '网址'
    }
  };
  const t = key => words[document.documentElement.lang.startsWith('zh') ? 'zh' : 'en'][key];
  const paths = {
    link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
    pdf: 'M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h6',
    voice: 'M9 5a3 3 0 1 1 6 0v7a3 3 0 1 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v4'
  };
  const form = document.querySelector('#editor');
  const composer = document.querySelector('#composer');
  const label = form.querySelector('.import-control');
  const compact = label.querySelector('span');
  compact.removeAttribute('data-text');
  const bar = document.createElement('div');
  bar.className = 'media-bar';
  label.before(bar);
  bar.append(label);
  for (const [kind,path] of Object.entries(paths)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'import-' + kind;
    button.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path/></svg><span></span>';
    button.querySelector('path').setAttribute('d', path);
    button.onclick = () => open(kind);
    bar.append(button);
  }
  function translate() {
    compact.textContent = t('text');
    label.title = t('textHelp');
    label.querySelector('input').setAttribute('aria-label', t('textHelp'));
    for (const kind of Object.keys(paths)) bar.querySelector('#import-' + kind + ' span').textContent = t(kind);
  }
  translate();
  document.addEventListener('memora:language', translate);

  function urlOf(value) {
    if (!/^https?:\/\//i.test(value) || /[\s\\]/.test(value) || value.length > 10000) return null;
    try {
      const url = new URL(value);
      if (!url.username && !url.password && url.href.length <= 10000) return url;
    } catch {}
    return null;
  }

  for (const body of document.querySelectorAll('#reader-body, #source-dialog > p')) {
    new MutationObserver(() => {
      if (body.firstElementChild) return;
      const url = urlOf(body.textContent.trim());
      if (!url) return;
      const anchor = document.createElement('a');
      anchor.href = url.href;
      anchor.textContent = url.href;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer nofollow';
      anchor.className = 'media-link';
      body.replaceChildren(anchor);
    }).observe(body, {childList:true});
  }

  function blank() {
    return composer.open && !label.hidden && !form.elements.title.value && !form.elements.content.value &&
      !draftImage && !form.elements.title.disabled;
  }

  function open(kind) {
    if (!blank()) {
      statusLabel.textContent = text('importBusy');
      return;
    }
    const panel = document.createElement('dialog');
    panel.id = 'media-panel';
    panel.setAttribute('aria-labelledby','media-heading');
    panel.innerHTML = '<h2 id="media-heading"></h2><p class="media-guide"></p><div class="media-choices"></div><p role="status"></p><div class="actions"><button type="button" id="media-cancel"></button><button type="button" class="primary" hidden></button></div>';
    const find = selector => panel.querySelector(selector);
    const note = find('[role=status]');
    const choices = find('.media-choices');
    const confirm = find('.primary');
    const version = ++editorVersion;
    const request = new AbortController();
    const current = () => panel.open && version === editorVersion;
    const voice = kind === 'voice';
    const invalid = voice ? 'invalidVoice' : 'invalidPdf';
    const limit = voice ? 'limitVoice' : 'limitPdf';
    let cleanup = () => {};
    function message(key, error = true) {
      note.textContent = key ? t(key) : '';
      note.classList.toggle('error', error);
    }
    function close() { panel.close(); }
    function fill(title, content) {
      if (!current()) return;
      close();
      if (!blank()) {
        statusLabel.textContent = text('importBusy');
        return;
      }
      form.elements.title.value = title.length <= 120 ? title : '';
      form.elements.content.value = content;
      form.dataset.importKind = kind;
      form.elements.title.focus();
      statusLabel.textContent = '';
    }
    find('h2').textContent = t(kind + 'Title');
    find('.media-guide').textContent = t(kind + 'Help');
    const cancel = find('#media-cancel');
    cancel.textContent = t('cancel');
    cancel.onclick = close;
    panel.onclose = () => {
      request.abort();
      cleanup();
      composer.removeEventListener('close', close);
      panel.remove();
    };
    composer.addEventListener('close', close);
    document.body.append(panel);
    if (kind === 'link') {
      const input = document.createElement('input');
      input.type = 'url';
      input.maxLength = 10000;
      input.placeholder = 'https://';
      input.setAttribute('aria-label', t('address'));
      choices.append(input);
      confirm.hidden = false;
      confirm.textContent = t('add');
      confirm.onclick = () => {
        const url = urlOf(input.value.trim());
        if (!url) return message('invalidLink');
        fill(url.hostname, url.href);
      };
      input.onkeydown = e => { if (e.key === 'Enter') confirm.click(); };
      panel.showModal();
      return;
    }

    async function convert(file) {
      for (const b of choices.querySelectorAll('button')) b.disabled = true;
      confirm.disabled = true;
      message('working', false);
      try {
        let payload = file;
        if (voice) {
          try { payload = await wave(file); }
          catch (err) { return message(err instanceof RangeError ? limit : invalid); }
        }
        if (!current()) return;
        const data = new FormData();
        data.append('file', payload, voice ? 'voice.wav' : 'document.pdf');
        const res = await fetch('/api/v1/media/' + kind, {method:'POST', body:data,
          headers:{'X-CSRF-TOKEN':csrfToken}, signal:AbortSignal.any([request.signal, AbortSignal.timeout(65000)])});
        if (!res.ok) return message(({413:limit, 415:invalid, 422:invalid, 429:'busy', 503:'unavailable'})[res.status] || 'problem');
        const result = await res.json();
        if (!result.text?.trim() || result.text.length > 10000) return message(invalid);
        const title = file.name ? file.name.replace(/\.[^.]+$/, '').trim() : '';
        fill(title || t(kind + 'Title'), result.text);
      } catch {
        if (current()) message('problem');
      } finally {
        for (const b of choices.querySelectorAll('button')) b.disabled = false;
        confirm.disabled = false;
      }
    }

    panel.showModal();
    message('working', false);
    fetch('/api/v1/media', {cache:'no-store', signal:AbortSignal.any([request.signal, AbortSignal.timeout(8000)])})
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(available => {
        if (!current()) return;
        if (!available[kind]) return message('unavailable');
        message('');
        const picker = document.createElement('input');
        picker.type = 'file';
        picker.accept = voice ? 'audio/*' : '.pdf,application/pdf';
        picker.hidden = true;
        const choose = document.createElement('button');
        choose.type = 'button';
        choose.textContent = t(voice ? 'audio' : 'file');
        choose.onclick = () => picker.click();
        const ready = voice ? setupVoice() : convert;
        picker.onchange = () => {
          const file = picker.files[0];
          picker.value = '';
          if (!file) return;
          if (file.size > 10 * 1024 * 1024) return message(limit);
          ready(file);
        };
        choices.append(choose, picker);
        choose.focus();
        function setupVoice() {
          confirm.textContent = t('transcribe');
          const preview = document.createElement('audio');
          preview.controls = true;
          preview.hidden = true;
          choices.after(preview);
          function ready(blob) {
            if (!current()) return;
            message('');
            URL.revokeObjectURL(preview.src);
            preview.src = URL.createObjectURL(blob);
            preview.hidden = confirm.hidden = false;
            confirm.onclick = () => { preview.pause(); convert(blob); };
          }
          const release = voiceRecorder(choices, choose, preview, confirm, ready, message, current);
          cleanup = () => {
            release();
            preview.pause();
            URL.revokeObjectURL(preview.src);
          };
          return ready;
        }
      }).catch(() => { if (current()) message('problem'); });
  }

  function voiceRecorder(choices, choose, preview, confirm, ready, message, current) {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'media-record';
    button.textContent = t('record');
    choices.append(button);
    let recorder, stream, timer;
    function stop() {
      clearInterval(timer);
      if (recorder?.state === 'recording') recorder.stop();
      stream?.getTracks().forEach(track => track.stop());
    }
    function reset() {
      clearInterval(timer);
      stream?.getTracks().forEach(track => track.stop());
      button.textContent = t('record');
      button.setAttribute('aria-pressed', 'false');
      choose.disabled = button.disabled = false;
    }
    button.onclick = async () => {
      if (recorder?.state === 'recording') {
        button.disabled = true;
        stop();
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return message('noMic');
      message('');
      choose.disabled = button.disabled = true;
      try {
        preview.pause();
        stream = await navigator.mediaDevices.getUserMedia({audio:true});
        if (!current()) return stop();
        const chunks = [];
        recorder = new MediaRecorder(stream);
        recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        recorder.onstop = () => {
          reset();
          const blob = new Blob(chunks, {type:recorder.mimeType});
          if (!blob.size || blob.size > 10 * 1024 * 1024) return message('invalidVoice');
          ready(blob);
        };
        recorder.onerror = () => {
          recorder.onstop = null;
          reset();
          message('noMic');
        };
        recorder.start();
        preview.hidden = confirm.hidden = true;
        button.setAttribute('aria-pressed','true');
        button.disabled = false;
        const end = Date.now() + 90000;
        const tick = () => {
          const seconds = Math.ceil((end - Date.now()) / 1000);
          if (seconds <= 0) return stop();
          button.textContent = t('stop') + ' · ' + Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0');
        };
        tick();
        timer = setInterval(tick, 500);
      } catch {
        reset();
        message('noMic');
      }
    };
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', hide);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', hide);
    };
  }

  // Decode only on the device. The server receives canonical mono PCM without the original file name or metadata.
  async function wave(blob) {
    const context = new OfflineAudioContext(1, 16000, 16000);
    const a = await context.decodeAudioData(await blob.arrayBuffer());
    if (!a.length || a.duration > 90 || a.sampleRate !== 16000) throw new RangeError();
    const size = a.length * 2;
    const view = new DataView(new ArrayBuffer(44 + size));
    const label = (offset, tag) => [...tag].forEach((v,i) => view.setUint8(offset + i, v.charCodeAt(0)));
    label(0, 'RIFF');
    view.setUint32(4, 36 + size, true);
    label(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, 16000, true);
    view.setUint32(28, 32000, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    label(36, 'data');
    view.setUint32(40, size, true);
    const channels = Array.from({length:a.numberOfChannels}, (_,i) => a.getChannelData(i));
    for (let i = 0; i < a.length; i++) {
      let value = 0;
      for (const channel of channels) value += channel[i];
      view.setInt16(44 + i*2, Math.max(-1,Math.min(1,value/channels.length)) * 32767, true);
    }
    return new Blob([view], {type:'audio/wav'});
  }
})();
