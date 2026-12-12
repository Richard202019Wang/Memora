// Network only for every private resource. The offline scratchpad lives in memory until closed.
const offline = `<!DOCTYPE html><html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline · Memora</title><meta name="theme-color" content="#f8f7f3">
<style>
* { box-sizing: border-box; }
body {
  min-height: 100svh;
  margin: 0;
  padding: 32px 16px;
  display: grid;
  place-items: center;
  grid-template-columns: minmax(0,1fr);
  background: radial-gradient(circle,#dedcd5 .7px,transparent 1px) 0 0/19px 19px,#f8f7f3;
  font: 16px/1.55 "DM Sans",-apple-system,BlinkMacSystemFont,system-ui,"PingFang SC",sans-serif;
  color: #252521;
  -webkit-font-smoothing: antialiased;
}
main {
  position: relative;
  border: 1px solid #e6e2da;
  background: #fff;
  border-radius: 18px;
  box-shadow: 0 3px 4px #40352608,0 10px 30px #4738180a;
}
main::before {
  content: "";
  position: absolute;
  top: -12px;
  right: 11%;
  width: 82px;
  height: 27px;
  transform: rotate(5deg);
  background: #ffda46da;
  clip-path: polygon(1% 0,100% 1%,98% 20%,100% 44%,98% 67%,100% 98%,0 100%,2% 76%,0 48%,2% 23%);
}
.brand { display: flex; align-items: center; gap: 9px; font-size: 27px; font-weight: 800; letter-spacing: -.065em; line-height: 1.1; }
p, small { color: #68665f; }
:focus-visible { outline: 3px solid #895114; outline-offset: 3px; }
::selection { color: #252521; background: #ffdc42; }
button { font: inherit; font-weight: 600; color: white; background: #242422; border: none; padding: 13px 19px; border-radius: 28px; cursor: pointer; }
button:hover { background: #3c3a36; }
main { width: min(100%,560px); padding: clamp(19px,6vw,36px); }
h1 { margin: 0 0 24px; }
p { font-size: 15px; }
textarea {
  display: block;
  width: 100%;
  min-height: 190px;
  color: inherit;
  background: #fffbdf;
  font: inherit;
  border: 1px solid #e8dfb1;
  border-radius: 12px;
  padding: 14px;
  resize: vertical;
}
nav { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 18px; }
a { text-decoration: none; padding: 13px 19px; font-weight: 600; color: #252521; background: #f3f2ed; border-radius: 28px; }
a:hover { background: #fff2aa; }
@media (max-width:405px) {
  button, a { flex: 1 0 auto; padding: 13px 11px; text-align: center; font-size: 14px; }
}
</style>
<main><h1 class="brand"><svg width="38" height="38" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">
  <path fill="#ffda3e" d="M40 1C70 1 79 10 79 40S70 79 40 79 1 70 1 40 10 1 40 1Z"/>
  <g transform="rotate(-9 40 40)" stroke="#1c1c20" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <path stroke-width="8.6" d="M16 48q6-32 13-22c3 4 .5 23 4 20 5-5 10-26 15-20 4 4-2 24 2 20 5-5 12-24 15-19 3 4 0 17-2 24"/>
    <path stroke-width="4.5" d="M31 56q9 9 20 .5"/>
  </g>
</svg>Memora</h1><p id="notice"></p><textarea aria-label="Draft / 草稿" maxlength="10000"></textarea>
<nav><button id="save"></button><a href="/" id="retry"></a></nav>
</main>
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
