// Read one aggregate on profile entry. No original image is fetched by this panel.
(() => {
  const panel = document.createElement('section');
  panel.id = 'image-storage';
  panel.setAttribute('aria-labelledby', 'image-storage-heading');
  const top = document.createElement('div');
  const title = document.createElement('h3');
  title.id = 'image-storage-heading';
  const total = document.createElement('span');
  total.id = 'image-storage-total';
  top.append(title, total);
  const bar = document.createElement('meter');
  bar.setAttribute('aria-labelledby', title.id);
  bar.hidden = true;
  const details = document.createElement('p');
  details.setAttribute('role', 'status');
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.hidden = true;
  panel.append(top, bar, details, retry);
  document.querySelector('#account-page .member').append(panel);

  let active = false;
  let version = 0;
  let usage;
  let failed = false;

  function formatBytes(bytes) {
    const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
    let unit = 0;
    while (bytes >= 1024 && unit < units.length - 1) {
      bytes /= 1024;
      unit++;
    }
    const amount = bytes.toLocaleString(document.documentElement.lang, {maximumFractionDigits: 2});
    return amount + ' ' + units[unit];
  }

  function render() {
    const zh = document.documentElement.lang.startsWith('zh');
    title.textContent = zh ? '图片存储' : 'Photo storage';
    total.textContent = '';
    retry.hidden = !failed;
    retry.textContent = zh ? '重试' : 'Retry';
    bar.hidden = true;
    details.classList.toggle('error', failed);
    if (failed) {
      details.textContent = zh ? '暂时无法读取用量。' : 'Could not load usage.';
      return;
    }
    if (!usage) {
      details.textContent = zh ? '正在读取…' : 'Loading…';
      return;
    }
    const {usedBytes, quotaBytes, imageCount} = usage;
    total.textContent = formatBytes(usedBytes);
    const count = zh ? imageCount + ' 张原图' : imageCount + (imageCount === 1 ? ' original' : ' originals');
    let limit = zh ? '未设置总容量上限' : 'No account limit';
    if (quotaBytes > 0) {
      total.textContent += ' / ' + formatBytes(quotaBytes);
      bar.max = quotaBytes;
      bar.value = Math.min(usedBytes, quotaBytes);
      bar.setAttribute('aria-valuetext', total.textContent);
      bar.hidden = false;
      const full = usedBytes >= quotaBytes;
      const remaining = formatBytes(Math.max(0, quotaBytes - usedBytes));
      limit = full ? (zh ? '已达到容量上限' : 'Storage limit reached')
        : (zh ? '剩余 ' + remaining : remaining + ' available');
      details.classList.toggle('error', full);
    }
    details.textContent = count + ' · ' + limit;
  }

  async function load() {
    if (!active || location.hash !== '#profile') return;
    const request = ++version;
    usage = null;
    failed = false;
    render();
    try {
      const response = await fetch('/api/v1/profile/storage', {cache: 'no-store', signal: AbortSignal.timeout(10000)});
      if (response.status === 401) return location.reload();
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (request !== version) return;
      usage = data;
    } catch {
      if (request !== version) return;
      failed = true;
    }
    render();
  }

  retry.onclick = load;
  document.addEventListener('memora:signed-in', () => { active = true; load(); });
  document.addEventListener('memora:language', render);
  window.addEventListener('hashchange', load);
  render();
})();
