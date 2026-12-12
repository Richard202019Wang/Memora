// Network only for every private resource. The offline scratchpad lives in memory until closed.
const offline = `<!DOCTYPE html><html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline · Memora</title><style>
body{background:#faf9f6;color:#173c31;font:16px/1.5 system-ui;width:min(88%,540px);margin:10vh auto}
h1{font:36px Georgia,serif}textarea{box-sizing:border-box;width:100%;min-height:190px;font:inherit;border:1px solid #a2b2a9;border-radius:16px;padding:14px}button,a{font:inherit;color:white;background:#195943;padding:12px 14px;border:none;border-radius:12px;display:inline-block;text-decoration:none;margin:12px 5px 0 0}a{background:#e2efe6;color:#195943}
</style><h1>Memora</h1><p id="notice"></p><textarea aria-label="Draft / 草稿" maxlength="10000"></textarea>
<button id="save"></button><a href="/" id="retry"></a>
<script>
const zh=navigator.language.startsWith('zh');
document.documentElement.lang=zh?'zh-CN':'en';
document.getElementById('notice').textContent=zh?'暂时连不上 Mac。草稿只在当前页面中，请在重试或退出前下载。恢复连接后，在新建笔记中导入文本。':'Your Mac is out of reach. Download your draft before retrying or closing this page. Import the text into a new note after reconnecting.';
const draft=document.querySelector('textarea'),save=document.getElementById('save'),retry=document.getElementById('retry');
retry.textContent=zh?'重新连接':'Reconnect';save.textContent=zh?'下载草稿':'Download draft';
save.onclick=()=>{if(!draft.value.trim())return;const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([draft.value],{type:'text/plain'}));link.download='Memora draft.txt';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000)};
retry.onclick=()=>!draft.value||confirm(zh?'重新连接会清空此页，已下载草稿吗？':'Reconnecting clears this page. Have you downloaded your draft?');
</script></html>`;
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.mode !== 'navigate' || req.method !== 'GET' || !['/', '/index.html'].includes(new URL(req.url).pathname)) return;
  event.respondWith(fetch(req).catch(() => new Response(offline, {
    headers: {'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}
  })));
});
