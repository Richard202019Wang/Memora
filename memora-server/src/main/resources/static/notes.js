const strings = {
  en: {
    quotaExceeded: 'This photo would exceed your storage limit. Try a smaller file or free up space.',
    importText: 'Import text or Markdown', importError: 'Choose a valid UTF-8 .txt or .md file with up to 10,000 characters.',
    importBusy: 'Start a blank note to import a file. Your draft is unchanged.',
    motto: 'A place to remember.', promise: 'Your notes, photos and the stories in between.',
    welcome: 'Welcome back', signInCopy: 'Sign in to your Memora notebook.', signUpCopy: 'Start a private collection of your own.',
    resetCopy: 'Verify your email to create a new password.', profileIntro: 'Manage your identity and sign-in settings.',
    searchLibrary: 'Search your collection', allNotes: 'All notes', photos: 'Photos', written: 'Text',
    gridView: 'Grid view', listView: 'List view', more: 'Load more', noMatches: 'No matching notes',
    tryAnother: 'Try another search or clear the filters.', clearFilters: 'Clear filters', or: 'or',
    emptyAction: 'Create your first note', hidePassword: 'Hide password', showPassword: 'Show password',
    navNotes: 'Collection', shortNew: 'New', noNotes: 'Your collection is empty',
    clearAnswers: 'Clear answers', askHeading: 'What are you looking for?', askIntro: 'Find something you saved, then open the original note or photo.',
    foodIdea: 'Find a restaurant', foodQuestion: 'Which restaurants did I save?',
    bookIdea: 'Revisit my reading list', bookQuestion: 'Which books did I want to read?',
    tripIdea: 'Recall a trip', tripQuestion: 'Which places did I save for my trip?',
    askNotes: 'Ask my notes', askLabel: 'What would you like to find?', askHint: 'Which Japanese restaurants did I save?',
    passagesReviewed: 'Checked {count} passages…', scanAll: 'Check every note (slower)', answerLanguage: 'Answer language', autoLanguage: 'Match my question', askSubmit: 'Ask', closeSource: 'Close',
    checkingPassage: 'Related passage · checking your question…', thinking: 'Searching your notes…', indexing: 'Preparing more notes for search…', insufficient: 'I couldn’t find enough evidence in your notes.',
    aiUnavailable: 'The local assistant is unavailable. Check that Ollama is running and both models are installed.',
    aiBusy: 'Another question is being answered. Try again shortly.', sourceMissing: 'This note is no longer available.',
    openSource: 'Open note', askTimeout: 'This search timed out. Try again.',
    stopSearch: 'Stop', searchStopped: 'Stopped waiting. You can edit your question or try again.',
    indexWait: 'Notes are still being indexed in the background. Try your question again later.',
    needSubject: 'What kind of thing do you remember, or where did you come across it?', multipleNames: 'I found more than one match. Which one did you mean?', photoPending: 'Your photos are saved. Try this search again after local analysis finishes.', uploading: 'Saving your photo…', pendingPhoto: 'Identifying photo', cardFailed: 'Analysis paused', failedPhoto: 'Photo saved. Analysis is unavailable.', retryPhoto: 'Retry analysis', captionLabel: 'AI photo description',
    attachImage: 'Attach a photo or screenshot', pasteHint: 'Drop or paste a PNG or JPEG (up to 10 MB). Leave the title blank for an automatic title after saving.',
    original: 'Open original image', detected: 'Recognized text', noText: 'No readable text found in this image.',
    discardPhoto: 'Discard selected image',
    imageType: 'Choose a PNG or JPEG image.', imageSize: 'Image exceeds the limit. Crop it and try again.',
    invalidPhoto: 'Could not read this image. Choose a valid PNG or JPEG.',
    myProfile: 'My profile', displayName: 'Display name', biography: 'Bio', editProfile: 'Edit profile',
    nameRequired: 'Enter a display name.', detailsSaved: 'Profile updated.', noteCount: 'Saved notes',
    security: 'Sign-in & security', localPassword: 'Memora password', connected: 'Linked', unlinked: 'Not linked',
    enabled: 'Set', notSet: 'Not set', setPassword: 'Set password', changePassword: 'Change password',
    currentPassword: 'Current password', useCode: 'Verify by email instead', useCurrent: 'Use current password',
    confirmEmail: 'To confirm this change, send a code to', passwordGuide: 'Enter your current Memora password to continue.',
    passwordHelp: 'Use 15–128 characters. Saving signs out other devices. Your Google password stays unchanged.',
    passwordSaved: 'Password saved. You can sign in with your username or email. Other devices have been signed out.',
    wrongCurrent: 'Check your current Memora password or verify by email.',
    passwordRules: 'Choose a stronger passphrase of 15–128 characters.',
    differentPassword: 'Choose a different password. If you used a code, request a new one.',
    language: '简体中文', heading: 'My collection', compose: 'New note', recent: 'Recent notes',
    identifier: 'Username or email', forgot: 'Forgot password?', reset: 'Reset password', back: 'Back to sign in',
    newPassword: 'New password', resetSent: 'If this email belongs to an account, a reset code will arrive shortly.',
    resetRules: 'Use 15–128 characters. This sets a Memora password and signs you out on all devices. Your Google password stays unchanged.',
    resetDone: 'Password saved. Sign in with your email and new password.', weak: 'Choose a stronger password and request a new code.',
    linkTitle: 'Connect your account', link: 'Link Google and open my notebook',
    linkInfo: 'This email already has a Memora account. Request a code at the registered address to keep your existing username and notes.',
    blocked: 'This email is linked to another Google account. Sign out and use the original account.',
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
    emailTaken: 'This email already has a notebook. Sign in, use Google, or choose Forgot password to set a Memora password.',
    conflict: 'Username or email already registered. Sign in or request a new code with different details.', invalid: 'Check your username and password.',
    offline: 'Could not connect. Refresh and try again.', edit: 'Edit', remove: 'Delete',
    confirm: 'Permanently delete this note?', change: 'Edit note', update: 'Save changes', cancel: 'Cancel',
    failure: 'Could not complete the action. Refresh and try again.',
    title: 'Note title', body: 'What would you like to remember?', save: 'Save note',
    refresh: 'Refresh', loading: 'Loading…', empty: 'Write a note or save a screenshot to start your collection.',
    saved: 'Note saved', savedPreparing: 'Saved · Preparing for questions', savedReady: 'Saved · Ready for questions', required: 'Enter a title and add some text or an image.',
    loadError: 'Could not load notes. Try refreshing.', saveError: 'Save failed. Your draft is still here.'
  },
  zh: {
    quotaExceeded: '图片会超出存储上限，请选择较小的文件或释放空间。',
    importText: '导入文本或 Markdown', importError: '请选择 UTF-8 编码的 .txt 或 .md 文件，最多 10,000 个字符。',
    importBusy: '请在空白笔记中导入文件，当前草稿已保留。',
    motto: '把日子，慢慢收藏。', promise: '写下思绪，留下照片，随时找回生活里的片刻。',
    welcome: '欢迎回来', signInCopy: '登录你的 Memora 笔记本。', signUpCopy: '创建你的私人收藏。',
    resetCopy: '验证邮箱后即可设置新密码。', profileIntro: '管理个人资料和登录设置。',
    searchLibrary: '搜索收藏', allNotes: '全部', photos: '照片', written: '文字',
    gridView: '网格视图', listView: '列表视图', more: '加载更多', noMatches: '没有匹配的笔记',
    tryAnother: '试试其他搜索词，或清除筛选条件。', clearFilters: '清除筛选', or: '或',
    emptyAction: '写下第一条笔记', hidePassword: '隐藏密码', showPassword: '显示密码',
    navNotes: '收藏', shortNew: '新建', noNotes: '收藏还是空的',
    clearAnswers: '清空回答', askHeading: '想找回什么？', askIntro: '问问你收藏过的事，顺着回答翻回那条笔记或原图。',
    foodIdea: '找一家餐厅', foodQuestion: '我之前收藏了哪些餐厅？',
    bookIdea: '翻翻我的书单', bookQuestion: '我记下了哪些想读的书？',
    tripIdea: '回顾旅行计划', tripQuestion: '我为旅行收藏了哪些想去的地方？',
    askNotes: '问笔记', askLabel: '想在笔记里找什么？', askHint: '我之前收藏了哪些日本餐厅？',
    passagesReviewed: '已检查 {count} 个笔记片段…', scanAll: '逐条检查全部笔记（较慢）', answerLanguage: '回答语言', autoLanguage: '跟随提问语言', askSubmit: '提问', closeSource: '关闭',
    checkingPassage: '相关原文 · 正在核对答案…', thinking: '正在检索你的笔记…', indexing: '正在为更多笔记建立索引…', insufficient: '你的笔记中没有足够的依据来回答这个问题。',
    aiUnavailable: '本地助手暂时不可用，请检查 Ollama 和两个模型。', aiBusy: '助手正在处理另一个问题，请稍后再试。',
    sourceMissing: '这条笔记已无法打开。', openSource: '打开笔记', askTimeout: '检索超时，请重试。',
    stopSearch: '停止', searchStopped: '已停止等待。你可以修改问题或重新提问。',
    indexWait: '笔记还在后台建立索引，请稍后重新提问。',
    needSubject: '你还记得它是什么，或者在哪儿见过吗？给我一点线索就好。', multipleNames: '你记过好几个可能的名字。你指的是哪一个？', photoPending: '原图已保存，正在本地识图。等识图完成后再搜一次。', uploading: '正在保存原图…', pendingPhoto: '正在识图', cardFailed: '识图暂停', failedPhoto: '原图已保存，识图暂未完成。', retryPhoto: '重新识图', captionLabel: 'AI 图片描述',
    attachImage: '添加照片或截图', pasteHint: '拖入或粘贴 PNG 或 JPEG（最大 10 MB）。标题留空，保存后会在本地识图并命名。',
    original: '打开原图', detected: '识别文字', noText: '这张图片中没有识别到文字。',
    discardPhoto: '撤销所选图片',
    imageType: '请选择 PNG 或 JPEG 图片。', imageSize: '图片超过限制，请裁剪后重试。',
    invalidPhoto: '无法读取这张图片，请选择有效的 PNG 或 JPEG。',
    myProfile: '个人主页', displayName: '昵称', biography: '个人简介', editProfile: '编辑资料',
    nameRequired: '请输入昵称。', detailsSaved: '个人资料已保存。', noteCount: '笔记总数',
    security: '登录与安全', localPassword: 'Memora 密码', connected: '已绑定', unlinked: '未绑定',
    enabled: '已设置', notSet: '未设置', setPassword: '设置密码', changePassword: '修改密码',
    currentPassword: '当前密码', useCode: '改用邮箱验证码', useCurrent: '使用当前密码',
    confirmEmail: '请向以下邮箱发送验证码以确认操作：', passwordGuide: '请输入当前的 Memora 密码。',
    passwordHelp: '请使用 15–128 位密码。保存后，其他设备将退出登录，Google 密码不受影响。',
    passwordSaved: '密码已保存，可使用用户名或邮箱登录。其他设备已退出登录。',
    wrongCurrent: '当前 Memora 密码不正确，请重试或改用邮箱验证码。',
    passwordRules: '请设置更安全的 15–128 位密码。', differentPassword: '请设置不同的新密码。如已使用验证码，请重新获取。',
    language: 'English', heading: '我的收藏', compose: '新建笔记', recent: '最近的笔记',
    identifier: '用户名或邮箱', forgot: '忘记密码？', reset: '重置密码', back: '返回登录',
    newPassword: '新密码', resetSent: '如果此邮箱已注册，你将收到密码重置验证码。',
    resetRules: '请使用 15–128 位密码。设置 Memora 密码后，所有设备都会退出登录。Google 密码不受影响。',
    resetDone: '密码已保存，请使用邮箱和新密码登录。', weak: '请使用更安全的密码，并重新获取验证码。',
    linkTitle: '关联已有账号', link: '绑定 Google 并进入原笔记本',
    linkInfo: '此邮箱已注册 Memora。请向原注册邮箱发送验证码，验证后可保留原来的用户名和笔记。',
    blocked: '此邮箱已绑定另一个 Google 账号。请退出登录，使用原来的账号。',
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
    emailTaken: '此邮箱已有笔记本。请直接登录、使用 Google 登录，或点击“忘记密码”设置 Memora 密码。',
    conflict: '用户名或邮箱已注册，请登录或更换信息后重新获取验证码。', invalid: '请检查用户名和密码。',
    offline: '无法连接，请刷新重试。', edit: '编辑', remove: '删除',
    confirm: '确定永久删除这条笔记吗？', change: '编辑笔记', update: '保存修改', cancel: '取消',
    failure: '操作失败，请刷新重试。',
    title: '标题', body: '有什么想记下来的？', save: '保存笔记',
    refresh: '刷新', loading: '正在加载…', empty: '写下第一条笔记，或保存一张值得留住的截图。',
    saved: '笔记已保存', savedPreparing: '已保存 · 正在后台整理', savedReady: '已保存 · 可以提问了', required: '请填写标题，并添加正文或图片。',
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
let resetting = false;
const linkAccount = document.querySelector('#link-account');
const linkForm = document.querySelector('#link-form');
const linkSend = document.querySelector('#link-send');
const linkStatus = document.querySelector('#link-status');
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
  const creatingPassword = registering || resetting;
  document.querySelector('#login-name').hidden = credentials.elements.username.disabled = resetting;
  credentials.elements.username.maxLength = registering ? 40 : 254;
  if (registering) credentials.elements.username.pattern = '[A-Za-z0-9._\\-]{3,40}';
  else credentials.elements.username.removeAttribute('pattern');
  document.querySelector('#login-name span').dataset.text = registering ? 'username' : 'identifier';
  credentials.elements.password.parentElement.querySelector('span').dataset.text = resetting ? 'newPassword' : 'password';
  document.querySelector('#forgot').hidden = creatingPassword;
  document.querySelector('#providers').hidden = resetting;
  verification.hidden = verification.disabled = !creatingPassword;
  document.querySelector('#repeat').hidden = credentials.elements.confirmation.disabled = !creatingPassword;
  credentials.elements.password.minLength = creatingPassword ? 15 : 8;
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
  document.querySelector('#providers').replaceChildren(...(providers.google ? [element('p', text('or')), google] : []));
  renderSend();
}

sendCode.onclick = async () => {
  if (!emailField.reportValidity() || sending) return;
  const forReset = resetting;
  sending = true;
  renderSend();
  authStatus.textContent = '';
  try {
    const response = await write(resetting ? '/api/v1/reset-codes' : '/api/v1/registration-codes', 'POST', { email: emailField.value });
    if (resetting !== forReset || !(registering || resetting)) return;
    if (response.ok) {
      resendAt = Date.now() + 60000;
      const tick = setInterval(() => {
        renderSend();
        if (Date.now() >= resendAt) clearInterval(tick);
      }, 1000);
    }
    authStatus.textContent = text(response.ok ? (resetting ? 'resetSent' : 'sent') : response.status === 429 ? 'limited' : 'deliveryError');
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

const picker = document.querySelector('#photo-file');
let draftImage = null;
let draftUrl = '';
let existingPhoto = null;

function changeImage(file) {
  if (draftUrl) URL.revokeObjectURL(draftUrl);
  draftImage = file;
  draftUrl = file ? URL.createObjectURL(file) : '';
  picker.value = '';
  renderDraftImage();
}

function selectImage(file) {
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 10 * 1024 * 1024) {
    picker.value = '';
    statusLabel.textContent = text(file.size > 10 * 1024 * 1024 ? 'imageSize' : 'imageType');
    return;
  }
  changeImage(file);
  statusLabel.textContent = '';
}

const dropZone = document.querySelector('.photo-picker');
dropZone.addEventListener('dragover', event => {
  event.preventDefault();
  dropZone.classList.toggle('drag-over', !picker.disabled);
});
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
dropZone.addEventListener('drop', event => {
  event.preventDefault();
  dropZone.classList.remove('drag-over');
  if (!picker.disabled && event.dataTransfer.files.length) selectImage(event.dataTransfer.files[0]);
});

picker.onchange = () => { if (picker.files[0]) selectImage(picker.files[0]); };
editor.addEventListener('paste', event => {
  if (picker.disabled) return;
  const item = Array.from(event.clipboardData?.items || []).find(it => it.kind === 'file' && it.type.startsWith('image/'));
  if (!item) return;
  const file = item.getAsFile();
  if (file) {
    event.preventDefault();
    selectImage(file);
  }
});

function photoTitle(note, locale = language) {
  return locale === note.alternateLanguage && note.alternateTitle ? note.alternateTitle : note.title;
}

function photoDescription(note, locale = language) {
  return locale === note.alternateLanguage && note.alternateDescription ? note.alternateDescription : note.photoDescription;
}

function imageView(note) {
  const figure = document.createElement('figure');
  if (!note?.hasImage) return figure;
  const link = element('a', '');
  link.href = endpoint + '/' + note.id + '/image';
  link.target = '_blank';
  link.rel = 'noopener';
  const img = document.createElement('img');
  img.loading = 'lazy';
  img.alt = photoTitle(note);
  img.src = link.href;
  figure.className = 'photo-view';
  const open = element('span', text('original') + ' ↗');
  link.append(img, open);
  figure.append(link);
  if (note.analysisStatus === 'pending') figure.append(photoStatus(note));
  if (note.analysisStatus === 'failed') {
    figure.append(element('small', text('failedPhoto')));
    const retry = element('button', text('retryPhoto'));
    retry.type = 'button';
    retry.onclick = async () => {
      retry.disabled = true;
      try {
        const reply = await write(endpoint + '/' + note.id + '/retry-analysis', 'POST', {});
        if (reply.ok) {
          const updated = await fetch(endpoint + '/' + note.id, {cache:'no-store'});
          if (updated.ok && reader.open && reading?.id === note.id) openReader(await updated.json());
          await loadNotes();
        }
      } finally { retry.disabled = false; }
    };
    figure.append(retry);
  }
  if (note.photoDescription) {
    const detail = document.createElement('details');
    detail.append(element('summary', text('captionLabel')), element('p', photoDescription(note)));
    figure.append(detail);
  }
  if (note.recognizedText) {
    const detail = document.createElement('details');
    detail.append(element('summary', text('detected')), element('p', note.recognizedText));
    figure.append(detail);
  }
  return figure;
}

function renderDraftImage() {
  const box = document.querySelector('#photo-draft');
  box.replaceChildren();
  if (draftImage) {
    const img = document.createElement('img');
    img.src = draftUrl;
    img.alt = draftImage.name;
    const undo = element('button', text('discardPhoto'));
    undo.type = 'button';
    undo.onclick = () => changeImage(null);
    box.append(img, undo);
  } else if (existingPhoto) {
    box.append(imageView(existingPhoto));
  }
}

function photoStatus(note) {
  const status = element('small', text(note.analysisStatus === 'pending' ? 'pendingPhoto' : 'cardFailed'));
  status.className = 'photo-status ' + note.analysisStatus;
  return status;
}

const searchField = document.querySelector('#library-search');
const moreNotes = document.querySelector('#more-notes');
let typeFilter = 'all';
let hasMore = false;
let searchTimer;
let pageSize = 20;
function setView(view) {
  notes.dataset.view = view;
  for (const choice of ['grid', 'list']) {
    document.getElementById('view-' + choice).setAttribute('aria-pressed', String(view === choice));
  }
}
setView(localStorage.getItem('memora.view') === 'list' ? 'list' : 'grid');
for (const choice of ['grid', 'list']) {
  document.getElementById('view-' + choice).onclick = () => {
    localStorage.setItem('memora.view', choice);
    setView(choice);
  };
}
function filterType(value) {
  typeFilter = value;
  for (const filter of ['all', 'text', 'photos']) {
    document.getElementById('filter-' + filter).setAttribute('aria-pressed', String(filter === value));
  }
  clearTimeout(searchTimer);
  loadNotes();
}
for (const filter of ['all', 'text', 'photos']) {
  document.getElementById('filter-' + filter).onclick = () => filterType(filter);
}
searchField.oninput = () => {
  clearTimeout(searchTimer);
  clearTimeout(photoPoll);
  requestId++;
  moreNotes.disabled = true;
  searchTimer = setTimeout(loadNotes, 180);
};
moreNotes.onclick = () => loadNotes('more');
function resetFilters() {
  searchField.value = '';
  filterType('all');
}

function renderNotes() {
  moreNotes.hidden = Boolean(listMessage) || !hasMore;
  const filtered = typeFilter !== 'all' || searchField.value.trim();
  const today = document.querySelector('#today');
  today.textContent = new Intl.DateTimeFormat(document.documentElement.lang, {
    weekday: 'long', month: 'long', day: 'numeric'
  }).format(new Date());
  notes.classList.toggle('empty-library', listMessage === 'empty');
  refresh.hidden = listMessage !== 'loadError';
  if (listMessage === 'empty') {
    const art = element('div', '');
    art.className = 'index-cards';
    art.setAttribute('aria-hidden', 'true');
    art.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
    const start = element('button', text(filtered ? 'clearFilters' : 'emptyAction'));
    start.type = 'button';
    start.onclick = filtered ? resetFilters : () => openEditor();
    notes.replaceChildren(art, element('h3', text(filtered ? 'noMatches' : 'noNotes')),
      element('p', text(filtered ? 'tryAnother' : 'empty')), start);
    return;
  }
  if (listMessage) {
    notes.replaceChildren(element('p', text(listMessage)));
    return;
  }
  const format = new Intl.DateTimeFormat(document.documentElement.lang, {dateStyle: 'medium'});
  notes.replaceChildren(...records.map(note => {
    const card = element('button', '');
    card.type = 'button';
    card.className = 'collection-card';
    card.dataset.paper = String(note.id % 4);
    const title = element('strong', photoTitle(note));
    const time = element('time', format.format(new Date(note.createdAt)));
    time.dateTime = note.createdAt;
    const showExcerpt = () => {
      card.classList.remove('photo-card');
      card.classList.add('text-note');
      const excerpt = element('span', note.content.trim().slice(0, 350));
      excerpt.className = 'text-excerpt';
      card.replaceChildren(title, excerpt, time);
    };
    if (note.hasImage) {
      const cover = element('span', '');
      cover.className = 'card-cover';
      const img = new Image();
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.onerror = showExcerpt;
      img.src = endpoint + '/' + note.id + '/image';
      cover.append(img);
      card.classList.add('photo-card');
      const caption = element('span', '');
      caption.className = 'photo-caption';
      const meta = element('span', '');
      meta.className = 'photo-meta';
      meta.append(time);
      const pendingTitle = note.analysisStatus !== 'ready' && ['Photo', '照片'].includes(note.title);
      if (!pendingTitle) caption.append(title);
      if (note.analysisStatus === 'pending' || note.analysisStatus === 'failed') meta.append(photoStatus(note));
      caption.append(meta);
      card.append(cover, caption);
    } else {
      showExcerpt();
    }
    card.onclick = () => openReader(note);
    return card;
  }));
}

const composer = document.querySelector('#composer');
const reader = document.querySelector('#note-reader');
const collectionStatus = document.querySelector('#collection-status');
let reading = null;
let readinessRequest = 0;
let readinessTimer;

function clearReadiness() {
  readinessRequest++;
  clearTimeout(readinessTimer);
  delete collectionStatus.dataset.text;
}

function watchReadiness(id) {
  clearReadiness();
  const request = readinessRequest;
  function display(key) {
    collectionStatus.dataset.text = key;
    collectionStatus.textContent = text(key);
  }
  async function check() {
    try {
      const response = await fetch('/api/v1/assistant/readiness/' + id, {cache: 'no-store'});
      if (!response.ok) throw new Error();
      const info = await response.json();
      if (request !== readinessRequest) return;
      if (info.status === 'preparing') readinessTimer = setTimeout(check, 2500);
      else display(info.status === 'ready' ? 'savedReady' : 'saved');
    } catch {
      if (request === readinessRequest) display('saved');
    }
  }
  display('savedPreparing');
  check();
}

function openReader(note) {
  reading = note;
  const date = document.querySelector('#reader-date');
  date.dateTime = note.createdAt;
  date.textContent = new Intl.DateTimeFormat(document.documentElement.lang, {dateStyle: 'long'}).format(new Date(note.createdAt));
  document.querySelector('#reader-title').textContent = photoTitle(note);
  document.querySelector('#reader-body').textContent = note.content;
  const media = document.querySelector('#reader-media');
  media.replaceChildren();
  if (note.hasImage) media.append(imageView(note));
  if (!reader.open) reader.showModal();
}

let editorVersion = 0;
const importText = document.querySelector('#import-text');
importText.onchange = async () => {
  const file = importText.files[0];
  if (!file) return;
  importText.value = '';
  const version = ++editorVersion;
  const draft = editor.elements;
  try {
    if (!/\.(txt|md)$/i.test(file.name) || file.size > 50000) throw new Error();
    const body = new TextDecoder('utf-8', {fatal:true}).decode(await file.arrayBuffer()).replace(/\r\n?/g,'\n');
    if (editorVersion !== version || !composer.open || picker.disabled) return;
    if (editingId !== null || draft.content.value || draft.title.value || draftImage) {
      statusLabel.textContent = text('importBusy');
      return;
    }
    if (!body.trim() || body.length > 10000 || body.includes('\0')) throw new Error();
    const name = file.name.replace(/\.[^.]+$/, '').trim();
    draft.title.value = name.length <= 120 ? name : '';
    draft.content.value = body;
    statusLabel.textContent = '';
    draft.title.focus();
  } catch {
    if (editorVersion === version && composer.open) statusLabel.textContent = text('importError');
  }
};

function openEditor(note = null) {
  editorVersion++;
  importText.closest('label').hidden = Boolean(note);
  editor.reset();
  editingId = note?.id ?? null;
  existingPhoto = note?.hasImage ? note : null;
  changeImage(null);
  editor.elements.title.value = note ? photoTitle(note) : '';
  editor.elements.content.value = note?.content || '';
  statusLabel.textContent = '';
  renderEditorLabels();
  clearReadiness();
  collectionStatus.textContent = '';
  composer.showModal();
  editor.elements.title.focus();
}

document.querySelector('#new-note').onclick = () => openEditor();
document.querySelector('#mobile-create').onclick = () => {
  location.hash = '#notes';
  openEditor();
};
document.querySelector('#close-reader').onclick = () => reader.close();
document.querySelector('#edit-note').onclick = () => {
  reader.close();
  openEditor(reading);
};
document.querySelector('#delete-note').onclick = async event => {
  const note = reading;
  const confirmation = document.querySelector('#delete-dialog');
  document.querySelector('#delete-target').textContent = photoTitle(note);
  confirmation.returnValue = '';
  confirmation.showModal();
  await new Promise(resolve => confirmation.addEventListener('close', resolve, {once: true}));
  if (confirmation.returnValue !== 'delete') return;
  const button = document.querySelector('#delete-note');
  button.disabled = true;
  try {
    const response = await write(endpoint + '/' + note.id, 'DELETE');
    if (!response.ok) throw new Error();
    reader.close();
    await loadNotes();
  } catch {
    reader.close();
    collectionStatus.textContent = text('failure');
  } finally {
    button.disabled = false;
  }
};

composer.addEventListener('cancel', event => {
  if (picker.disabled) event.preventDefault();
});

function renderEditorLabels() {
  for (const [selector, key] of [['#save', editingId === null ? 'save' : 'update'],
                                 ['#editor-heading', editingId === null ? 'compose' : 'change']]) {
    const node = document.querySelector(selector);
    node.dataset.text = key;
    node.textContent = text(key);
  }
}

function renderLanguage() {
  renderAuthOptions();
  document.querySelector('#auth-title').textContent = text(resetting ? 'reset' : registering ? 'register' : 'welcome');
  document.querySelector('#auth-intro').textContent = text(resetting ? 'resetCopy' : registering ? 'signUpCopy' : 'signInCopy');
  document.querySelector('#submit-auth').textContent = text(resetting ? 'reset' : registering ? 'register' : 'login');
  document.querySelector('#switch-auth').textContent = text(resetting ? 'back' : registering ? 'switchLogin' : 'switchRegister');
  document.querySelector('#rules').hidden = !registering && !resetting;
  document.querySelector('#rules').dataset.text = resetting ? 'resetRules' : 'rules';
  credentials.elements.password.autocomplete = (registering || resetting) ? 'new-password' : 'current-password';
  authStatus.textContent = '';
  renderEditorLabels();
  document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
  document.querySelectorAll('[data-text]').forEach(node => node.textContent = text(node.dataset.text));
  document.querySelectorAll('[data-hint]').forEach(node => {
    node.placeholder = text(node.dataset.hint);
    node.setAttribute('aria-label', node.placeholder);
  });
  statusLabel.textContent = '';
  renderAccount();
  renderDraftImage();
  renderNotes();
  if (reader.open && reading) openReader(reading);
  document.dispatchEvent(new Event('memora:language'));
}

let photoPoll;
async function loadNotes(mode = 'first') {
  clearTimeout(photoPoll);
  const id = ++requestId;
  const append = mode === 'more' && records.length;
  if (mode !== 'poll') pageSize = append ? records.length + 20 : 20;
  refresh.disabled = moreNotes.disabled = true;
  notes.setAttribute('aria-busy', 'true');
  try {
    const params = new URLSearchParams({q: searchField.value.trim(), type: typeFilter});
    const result = append ? [...records] : [];
    do {
      if (result.length) params.set('before', result.at(-1).id);
      const response = await fetch(endpoint + '/browse?' + params, {
        cache: 'no-store', signal: AbortSignal.timeout(10000)
      });
      if (response.status === 401) return location.reload();
      if (!response.ok) throw new Error();
      const page = await response.json();
      if (id !== requestId) return;
      result.push(...page.notes);
      hasMore = page.more;
    } while (hasMore && result.length < pageSize);
    if (result.some(note => note.analysisStatus === 'pending')) {
      photoPoll = setTimeout(() => loadNotes('poll'), 5000);
    }
    if (reader.open && reading?.analysisStatus === 'pending') {
      const updated = result.find(note => note.id === reading.id);
      if (updated && updated.analysisStatus !== 'pending') openReader(updated);
    }
    if (mode === 'poll' && !listMessage && JSON.stringify(records) === JSON.stringify(result)) return;
    records = result;
    listMessage = records.length ? '' : 'empty';
  } catch {
    if (id !== requestId) return;
    listMessage = 'loadError';
  } finally {
    if (id === requestId) {
      refresh.disabled = moreNotes.disabled = false;
      notes.removeAttribute('aria-busy');
    }
  }
  renderNotes();
}

editor.addEventListener('submit', async event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(editor));
  if (!draftImage && (!data.title.trim() || !(data.content.trim() || existingPhoto))) {
    statusLabel.textContent = text('required');
    return;
  }
  statusLabel.textContent = draftImage ? text('uploading') : '';
  if (!draftImage && existingPhoto && data.title === photoTitle(existingPhoto)) data.title = existingPhoto.title;
  const payload = draftImage ? new FormData(editor) : data;
  if (draftImage) {
    payload.set('image', draftImage);
    payload.set('language', language);
  }
  for (const field of editor.elements) field.disabled = true;
  try {
    const response = editingId === null
      ? await write(endpoint, 'POST', payload)
      : await write(endpoint + '/' + editingId, 'PUT', payload);
    if (!response.ok) {
      const errors = {413: 'imageSize', 415: 'imageType', 422: 'invalidPhoto', 507: 'quotaExceeded'};
      statusLabel.textContent = text(errors[response.status] || 'saveError');
      return;
    }
    composer.close();
    watchReadiness((await response.json()).id);
    resetFilters();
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
cancel.addEventListener('click', () => composer.close());
document.querySelector('#close-editor').onclick = () => { if (!picker.disabled) composer.close(); };
composer.addEventListener('cancel', event => {
  if (picker.disabled) event.preventDefault();
});
composer.addEventListener('close', () => {
  existingPhoto = null;
  changeImage(null);
  editor.reset();
});

async function write(url, method, data, timeoutMs = 10000) {
  const multipart = data instanceof FormData;
  const form = data instanceof URLSearchParams;
  const response = await fetch(url, {
    method,
    headers: {
      'X-CSRF-TOKEN': csrfToken,
      ...(multipart ? {} : {'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json'})
    },
    body: multipart || form ? data : JSON.stringify(data),
    signal: AbortSignal.timeout(multipart ? 60000 : timeoutMs)
  });
  if (response.status === 403 || (response.status === 401 && url !== '/api/v1/login')) {
    location.reload();
  }
  return response;
}

async function loadSession() {
  const response = await fetch('/api/v1/session', { cache: 'no-store' });
  if (response.status === 401) return location.reload();
  if (!response.ok) throw new Error();
  const session = await response.json();
  csrfToken = session.csrfToken;
  // The local Google client is registered for the Mac's loopback callback only.
  providers = ['8443', '18443'].includes(location.port) ? {} : session.providers;
  mailMode = session.mailMode;
  renderAuthOptions();
  document.querySelector('#identity').textContent = session.username || '';
  linkAccount.hidden = !(session.needsLink || session.linkBlocked);
  linkForm.hidden = !session.needsLink;
  document.querySelector('#blocked').hidden = !session.linkBlocked;
  linkSend.disabled = mailMode === 'disabled';
  if (session.needsLink && linkSend.disabled) linkStatus.textContent = text('disabled');
  access.hidden = Boolean(session.username || session.needsUsername || !linkAccount.hidden);
  onboarding.hidden = !session.needsUsername;
  logout.hidden = !access.hidden;
  accountLink.hidden = !session.username;
  document.body.classList.toggle('guest', !session.username);
  if (session.username) {
    document.dispatchEvent(new CustomEvent('memora:signed-in', {detail: {username: session.username}}));
  }
  accountLink.querySelector('.monogram').textContent = session.username?.[0].toUpperCase() || '';
  await showRoute();
  if (session.needsUsername) profile.elements.username.focus();
  if (session.username) await loadNotes();
}

linkSend.onclick = async () => {
  linkSend.disabled = true;
  try {
    const response = await write('/api/v1/google-link-codes', 'POST', {});
    linkStatus.textContent = text(response.ok ? 'sent' : response.status === 429 ? 'limited' : 'deliveryError');
    if (response.ok) {
      setTimeout(() => linkSend.disabled = false, 60000);
      return;
    }
  } catch {
    linkStatus.textContent = text('offline');
  }
  linkSend.disabled = false;
};

linkForm.onsubmit = async event => {
  event.preventDefault();
  const submit = linkForm.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    const result = await write('/api/v1/google-link', 'POST', { code: linkForm.elements.code.value });
    if (result.status === 409) return location.reload();
    if (!result.ok) {
      linkStatus.textContent = text(result.status === 422 ? 'badCode' : 'failure');
      return;
    }
    linkForm.reset();
    await loadSession();
    localStorage.setItem('memora.session', crypto.randomUUID());
  } catch {
    linkStatus.textContent = text('offline');
  } finally {
    submit.disabled = false;
  }
};

profile.onsubmit = async event => {
  event.preventDefault();
  const submit = profile.querySelector('button');
  submit.disabled = true;
  nameError.textContent = '';
  try {
    const result = await write('/api/v1/google-profile', 'POST', { username: profile.elements.username.value });
    if (!result.ok) {
      if (result.status === 409) await loadSession();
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

document.querySelector('#forgot').onclick = () => {
  const identifier = credentials.elements.username.value;
  credentials.reset();
  if (identifier.includes('@')) emailField.value = identifier;
  resetting = true;
  registering = false;
  resendAt = 0;
  renderLanguage();
};

document.querySelector('#switch-auth').onclick = () => {
  registering = !resetting && !registering;
  resetting = false;
  resendAt = 0;
  credentials.elements.code.value = '';
  credentials.elements.username.value = '';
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
    if (registering || resetting) {
      if (input.password !== input.confirmation) {
        authStatus.textContent = text('mismatch');
        return;
      }
      delete input.confirmation;
      if (resetting) {
        const result = await write('/api/v1/password-reset', 'POST', input);
        if (!result.ok) {
          authStatus.textContent = text(({400: 'weak', 422: 'badCode', 429: 'limited'})[result.status] || 'failure');
          return;
        }
        resetting = false;
        credentials.reset();
        credentials.elements.username.value = input.email;
        renderLanguage();
        authStatus.textContent = text('resetDone');
        localStorage.setItem('memora.session', crypto.randomUUID());
        return;
      }
      const created = await write('/api/v1/accounts', 'POST', input);
      if (!created.ok) {
        if (created.status === 409 && await created.text() === 'email_taken') {
          registering = false;
          credentials.reset();
          renderLanguage();
          credentials.elements.username.value = input.email;
          authStatus.textContent = text('emailTaken');
          return;
        }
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

const accountPage = document.querySelector('#account-page');
const accountLink = document.querySelector('#account-link');
const grid = accountPage.querySelector('.account-grid');
const details = document.querySelector('#edit-details');
const passwordForm = document.querySelector('#password-form');
const passwordSend = document.querySelector('#password-send');
const toggleProof = document.querySelector('#toggle-proof');
const detailsStatus = document.querySelector('#details-status');
const passwordFeedback = document.querySelector('#password-feedback');
const accountMessage = document.querySelector('#account-message');
const retryProfile = document.querySelector('#retry-profile');
let member;
let useEmailCode = false;
let profileRequest = 0;
let passwordResendAt = 0;
let passwordSending = false;

function feedback(node, key, error = false) {
  node.classList.toggle('error', error);
  node.dataset.message = key;
  node.textContent = key ? text(key) : '';
}

function renderPasswordSend() {
  const remaining = Math.ceil((passwordResendAt - Date.now()) / 1000);
  passwordSend.disabled = passwordSending || remaining > 0 || mailMode === 'disabled';
  passwordSend.textContent = remaining > 0 ? remaining + 's' : text('send');
}

function renderAccount() {
  if (!member || accountPage.hidden) return;
  const set = (id, value) => document.getElementById(id).textContent = value;
  set('member-name', member.displayName);
  set('member-handle', '@' + member.username);
  set('member-bio', member.bio);
  set('member-email', member.email || text('notSet'));
  set('member-count', new Intl.NumberFormat(language).format(member.noteCount));
  set('google-state', text(member.googleLinked ? 'connected' : 'unlinked'));
  set('password-state', text(member.hasPassword ? 'enabled' : 'notSet'));
  document.querySelector('#google-state').classList.toggle('active', member.googleLinked);
  document.querySelector('#password-state').classList.toggle('active', member.hasPassword);
  accountPage.querySelector('.monogram').textContent = Array.from(member.displayName)[0].toUpperCase();
  const action = text(member.hasPassword ? 'changePassword' : 'setPassword');
  set('password-heading', action);
  passwordForm.querySelector('[type="submit"]').textContent = action;
  passwordForm.elements.username.value = member.username;
  document.querySelector('#existing-password').hidden = passwordForm.elements.currentPassword.disabled = useEmailCode;
  document.querySelector('#account-code').hidden = passwordForm.elements.code.disabled = !useEmailCode;
  toggleProof.hidden = !member.hasPassword || !member.verified || mailMode === 'disabled';
  toggleProof.textContent = text(useEmailCode ? 'useCurrent' : 'useCode');
  const unavailable = useEmailCode && (!member.verified || mailMode === 'disabled');
  set('password-guide', unavailable ? text('disabled') : useEmailCode
    ? text('confirmEmail') + ' ' + member.email : text('passwordGuide'));
  passwordForm.querySelector('[type="submit"]').disabled = unavailable;
  renderPasswordSend();
  for (const node of accountPage.querySelectorAll('[data-message]')) {
    if (node.dataset.message) node.textContent = text(node.dataset.message);
  }
}

function editingProfile(open) {
  details.hidden = !open;
  document.querySelector('#edit-profile').hidden = open;
  details.elements.displayName.value = member.displayName;
  details.elements.bio.value = member.bio;
  if (open) details.elements.displayName.focus();
}

async function showRoute() {
  const id = ++profileRequest;
  const signedIn = !accountLink.hidden;
  window.scrollTo({top: 0, behavior: 'instant'});
  const viewingProfile = signedIn && location.hash === '#profile';
  const asking = signedIn && location.hash === '#ask';
  document.querySelector('#mobile-create').hidden = !signedIn;
  document.querySelector('#notes-link').hidden = !signedIn;
  document.querySelector('#notes-link').setAttribute('aria-current', !asking && !viewingProfile ? 'page' : 'false');
  document.querySelector('#ask-link').setAttribute('aria-current', asking ? 'page' : 'false');
  document.querySelector('#ask-link').hidden = !signedIn;
  document.querySelector('#ask-page').hidden = !asking;
  workspace.hidden = !signedIn || viewingProfile || asking;
  accountPage.hidden = !viewingProfile;
  accountLink.setAttribute('aria-current', viewingProfile ? 'page' : 'false');
  passwordForm.reset();
  member = null;
  if (!viewingProfile) return;
  accountPage.querySelector('h1').focus({ preventScroll: true });
  grid.hidden = retryProfile.hidden = true;
  feedback(accountMessage, 'loading');
  feedback(detailsStatus, '');
  feedback(passwordFeedback, '');
  try {
    const response = await fetch('/api/v1/profile', {cache: 'no-store', signal: AbortSignal.timeout(10000)});
    if (response.status === 401 || response.status === 403) return location.reload();
    if (!response.ok) throw new Error();
    const result = await response.json();
    if (id !== profileRequest) return;
    member = result;
    useEmailCode = !member.hasPassword;
    editingProfile(false);
    feedback(accountMessage, '');
    grid.hidden = false;
    renderAccount();
  } catch {
    if (id !== profileRequest) return;
    feedback(accountMessage, 'offline', true);
    retryProfile.hidden = false;
  }
}

window.addEventListener('hashchange', showRoute);
retryProfile.onclick = showRoute;
document.querySelector('#edit-profile').onclick = () => {
  feedback(detailsStatus, '');
  editingProfile(true);
};
document.querySelector('#discard-details').onclick = () => editingProfile(false);

details.onsubmit = async event => {
  event.preventDefault();
  const current = member;
  const displayName = details.elements.displayName.value.trim();
  const bio = details.elements.bio.value.trim();
  if (!displayName) return feedback(detailsStatus, 'nameRequired', true);
  const button = details.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const response = await write('/api/v1/profile', 'PUT', { displayName, bio });
    if (member !== current) return;
    if (!response.ok) throw new Error();
    Object.assign(member, { displayName, bio });
    editingProfile(false);
    renderAccount();
    feedback(detailsStatus, 'detailsSaved');
  } catch {
    feedback(detailsStatus, 'failure', true);
  } finally {
    button.disabled = false;
  }
};

toggleProof.onclick = () => {
  useEmailCode = !useEmailCode;
  passwordForm.elements.currentPassword.value = passwordForm.elements.code.value = '';
  feedback(passwordFeedback, '');
  renderAccount();
};

passwordSend.onclick = async () => {
  passwordSending = true;
  renderPasswordSend();
  try {
    const response = await write('/api/v1/profile/password-codes', 'POST', {});
    feedback(passwordFeedback, response.ok ? 'sent' : response.status === 429 ? 'limited' : 'deliveryError', !response.ok);
    if (response.ok) {
      passwordResendAt = Date.now() + 60000;
      const tick = setInterval(() => {
        renderPasswordSend();
        if (Date.now() >= passwordResendAt) clearInterval(tick);
      }, 1000);
      passwordForm.elements.code.focus();
    }
  } catch {
    feedback(passwordFeedback, 'offline', true);
  } finally {
    passwordSending = false;
    renderPasswordSend();
  }
};

passwordForm.onsubmit = async event => {
  event.preventDefault();
  const current = member;
  const fields = passwordForm.elements;
  if (fields.password.value !== fields.confirmation.value) return feedback(passwordFeedback, 'mismatch', true);
  const byCode = useEmailCode;
  const proof = byCode ? { code: fields.code.value } : { currentPassword: fields.currentPassword.value };
  const submit = passwordForm.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    const result = await write('/api/v1/profile/password', 'PUT', { ...proof, password: fields.password.value });
    if (member !== current) return;
    if (!result.ok) {
      const errors = {400: 'passwordRules', 409: 'differentPassword', 422: byCode ? 'badCode' : 'wrongCurrent', 429: 'limited'};
      return feedback(passwordFeedback, errors[result.status] || 'failure', true);
    }
    passwordForm.reset();
    member.hasPassword = true;
    useEmailCode = false;
    renderAccount();
    feedback(passwordFeedback, 'passwordSaved');
  } catch {
    feedback(passwordFeedback, 'offline', true);
  } finally {
    submit.disabled = false;
  }
};

window.addEventListener('storage', event => {
  if (event.key === 'memora.session') location.reload();
});
renderLanguage();
loadSession().catch(() => authStatus.textContent = text('offline'));
if (new URLSearchParams(location.search).get('login') === 'failed') authStatus.textContent = text('socialError');

// The bridge accepts this request only after pairing. A fresh visit checks pairing again.
if (location.protocol === 'https:' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => { /* The web app remains usable online. */ });
}
