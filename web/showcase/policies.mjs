// Static documents are readable by visitors and consent reviewers without JavaScript.
// Each section has a stable fragment and parallel English and Simplified Chinese copy.
const privacy = [
  [
    'demo',
    'The public demo',
    '公开演示',
    [
      'The demo starts with fictional notes. Your edits, questions and answers stay in this browser tab until you reset the demo, leave it or reload. Use examples here and keep private material in your own notebook.',
      'Memora adds no advertising or analytics trackers to these pages. GitHub Pages hosts this site and logs visitors’ IP addresses for security. See the <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">GitHub Privacy Statement</a>.',
    ],
    [
      '演示使用虚构笔记。编辑内容、问题和回答仅留在当前浏览器标签页，重置、退出演示或刷新后即消失。请用示例体验演示，私人资料请保存在自己的笔记本里。',
      '这些页面没有添加广告或分析追踪器。网站由 GitHub Pages 托管，GitHub 会出于安全目的记录访客的 IP 地址。请参阅 <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">GitHub 隐私声明</a>。',
    ],
  ],
  [
    'notebook',
    'Your private notebook',
    '私人笔记本',
    [
      'The person running your Memora server controls its database, backups and access settings. If someone else hosts it, that operator may be able to read stored data. Choose a host you trust.',
      'The server stores account details, password hashes when applicable, notes, attachments, extracted text, search vectors and feedback. It uses them to sign you in, find sources and answer questions with local models. A session cookie keeps you signed in. Browser storage remembers preferences such as language and layout.',
      'Email verification sends your address and a code through the configured mail service. Optional features can contact other providers. For example, an online place search sends your query to the selected map service.',
    ],
    [
      '运行 Memora 服务的人管理数据库、备份和访问权限。如果使用他人托管的服务，管理员可能读取存储的数据。请选择你信任的服务。',
      '服务器保存账号信息、密码哈希（如适用）、笔记、附件、提取的文字、搜索向量和反馈，供登录、查找来源及本地模型问答使用。会话 Cookie 维持登录状态，浏览器保存语言和布局等偏好。',
      '验证邮箱时，配置的邮件服务会处理你的邮箱地址和验证码。可选功能可能联系其他服务商，例如在线地点搜索会将查询词发送给所选地图服务。',
    ],
  ],
  [
    'google',
    'Google sign-in',
    'Google 登录',
    [
      'When you choose Google sign-in, Memora uses your Google account identifier and verified email to create, link or find your account. Your server stores these identifiers so you can return to the same notebook. Google handles your Google password.',
      'Signing in does not grant YouTube access. Connecting YouTube requires a separate choice and works with a different Google account.',
    ],
    [
      '使用 Google 登录时，Memora 使用 Google 账号标识和已验证的邮箱创建、关联或查找账号。你的服务器保存这些标识，以便下次打开同一本笔记。Google 密码由 Google 处理。',
      '登录不会授予 YouTube 访问权限。关联 YouTube 需要单独授权，你也可以使用另一个 Google 账号。',
    ],
  ],
  [
    'youtube',
    'YouTube playlists',
    'YouTube 播放列表',
    [
      'On installations with the optional YouTube connector, Memora uses YouTube API Services. Google grants read-only access to your YouTube account. That permission is broader than one playlist. Memora reads the names and IDs of playlists you own so you can choose one, including a private list.',
      'For that list, Memora reads item and video IDs, titles, channel names and descriptions to show links, search the list and refresh it on your schedule. It does not modify your YouTube account, download videos or send this data to AI models. Opening a video takes you to YouTube.',
      'The server caches the list in memory for up to 24 hours after each successful sync. It stores the playlist ID, sync interval and encrypted refresh token in its database. The last 10 sync summaries contain only times, triggers, outcomes and counts. Changing playlists or disconnecting clears these summaries. The key is stored separately on the server. This lets sync continue while your browser is closed.',
      'Use of the connector is subject to the <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>. See also the <a href="https://policies.google.com/privacy">Google Privacy Policy</a>.',
    ],
    [
      '如果你使用的版本提供 YouTube 关联功能，Memora 会调用 YouTube API 服务。Google 授予的只读权限覆盖你的 YouTube 账号，范围大于单个播放列表。Memora 读取你创建的播放列表名称和标识，供你选择其中一个，包括私密列表。',
      '对于选定的列表，Memora 读取条目和视频标识、标题、频道名及简介，用于展示链接、搜索和按设定的频率同步。它不会修改 YouTube 账号、下载视频或把这些数据发送给 AI 模型。打开视频时将前往 YouTube。',
      '每次成功同步后，服务器在内存中缓存列表最多 24 小时。数据库保存列表标识、同步频率和加密的刷新令牌，密钥单独存放在服务器上。最近 10 次同步摘要只记录时间、触发方式、结果和数量。更换播放列表或断开关联后清除这些摘要。关闭浏览器后仍可继续同步。',
      '使用关联功能须遵守 <a href="https://www.youtube.com/t/terms">YouTube 服务条款</a>。另请参阅 <a href="https://policies.google.com/privacy">Google 隐私政策</a>。',
    ],
  ],
  [
    'sharing',
    'Sharing and safeguards',
    '共享与保护',
    [
      'Memora uses Google data only to provide the features you connect. It exchanges authorization requests with Google and displays results to the signed-in user. It does not sell Google data, share it with advertisers or use it to train models. Read the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including its Limited Use requirements.',
      'Protect the device, database, keys and backups. Anyone who gains access to an unlocked session or the server could read private information. Use a trusted connection and sign out on shared devices.',
    ],
    [
      'Memora 仅使用 Google 数据提供你主动关联的功能，向 Google 发送授权请求，并向登录用户显示结果。Memora 不出售 Google 数据，不向广告商提供这些数据，也不用它们训练模型。详情请参阅 <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API 服务用户数据政策</a>，包括有限使用要求。',
      '请保护设备、数据库、密钥和备份。能使用已解锁会话或访问服务器的人可能读取私人信息。请使用可信连接，并在共用设备上退出登录。',
    ],
  ],
  [
    'controls',
    'Deletion and access',
    '删除与撤销授权',
    [
      'Use <strong>Connected accounts → YouTube → Disconnect YouTube</strong> to remove the live list, settings and local grant and request revocation from Google. You can also <a href="https://security.google.com/settings/security/permissions">revoke access in Google security settings</a>. Revocation may affect other permissions for the same Google project. If you revoke at Google first, disconnect in Memora too to clear local settings.',
      'You can edit or delete notes in your notebook. Account records and saved content otherwise remain on the host until removed. Revoking Google access does not delete a Memora account. Contact the server operator for account deletion, a copy of your data or help clearing backups. Older backups may retain records until the operator removes or rotates them.',
    ],
    [
      '在<strong>关联账号 → YouTube → 断开 YouTube</strong> 中移除当前列表、设置及本地授权，并向 Google 申请撤销权限。也可以在 <a href="https://security.google.com/settings/security/permissions">Google 安全设置</a>中撤销访问。这可能影响同一 Google 项目的其他权限。如果先在 Google 撤销，请同时在 Memora 断开，以清除本地设置。',
      '你可以编辑或删除笔记。账号记录和保存的内容会留在服务器上，直到被删除。撤销 Google 授权不会删除 Memora 账号。如需注销、获取数据副本或清理备份，请联系服务器管理员。旧备份可能保留记录，直到管理员删除或轮换备份。',
    ],
  ],
];

const terms = [
  [
    'use',
    'Using Memora',
    '使用 Memora',
    [
      'These terms cover Richard Wang’s Memora product site, its guest demo and the optional connections described here. By using these features, you agree to these terms. If someone else runs your notebook, check their access rules and privacy practices too.',
      'Use the guest demo with fictional examples. It resets when you leave. For lasting notes, use a private installation and keep your own backups.',
    ],
    [
      '这些条款适用于 Richard Wang 开发的 Memora 产品网站、访客演示及此处介绍的可选关联功能。使用这些功能即表示同意本条款。若笔记本由他人托管，请一并了解其访问规则和隐私做法。',
      '请在演示中使用虚构示例，离开后演示会重置。如需长期保存笔记，请使用私人部署并自行备份。',
    ],
  ],
  [
    'content',
    'Your content',
    '你的内容',
    [
      'You keep the rights you hold in your notes and files. Only save or connect content you have permission to use. Respect the privacy of people mentioned in your notes, photos and recordings.',
      'Memora processes the content you choose to provide so it can store, search and display it. A link or a citation does not grant permission to redistribute the original.',
    ],
    [
      '你继续享有自己对笔记和文件拥有的权利。仅保存或关联有权使用的内容，并尊重笔记、照片及录音中涉及人员的隐私。',
      'Memora 处理你主动提供的内容，以便保存、搜索和展示。获得链接或引用并不代表获得了转载原始内容的许可。',
    ],
  ],
  [
    'security',
    'Accounts and safety',
    '账号与安全',
    [
      'Protect your sign-in details, verification codes and connected accounts. Use only accounts and servers you are authorized to access. Do not bypass access controls, interfere with the service or collect another person’s private information without permission.',
      'If you run a server, secure its network access, software, credentials and backups. Tell users who can access their data and how they can request deletion.',
    ],
    [
      '请保护登录信息、验证码和关联账号。仅使用有权访问的账号与服务器。请勿绕过访问控制、干扰服务或未经许可收集他人的私人信息。',
      '如果你运行服务器，请保护网络入口、软件、凭据和备份，并告知用户谁可以访问数据以及如何申请删除。',
    ],
  ],
  [
    'connections',
    'Connected services',
    '关联服务',
    [
      'Google sign-in and YouTube sync are optional. By using the YouTube connector, you agree to be bound by the <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>. The connector uses YouTube API Services. Google describes its practices in the <a href="https://policies.google.com/privacy">Google Privacy Policy</a>.',
      'Providers may change permissions, limits or availability. A synced playlist can change or disappear when a video is removed or authorization ends. See the <a href="./privacy.html#controls">Privacy Policy</a> for how to disconnect and delete data.',
    ],
    [
      'Google 登录和 YouTube 同步均为可选功能。使用 YouTube 关联功能即表示你同意遵守 <a href="https://www.youtube.com/t/terms">YouTube 服务条款</a>。该功能使用 YouTube API 服务。Google 的数据处理方式见 <a href="https://policies.google.com/privacy">Google 隐私政策</a>。',
      '服务商可能调整权限、限额或可用性。视频被移除或授权结束时，同步列表可能变化或消失。断开连接和删除数据的方法见<a href="./privacy.zh.html#controls">隐私政策</a>。',
    ],
  ],
  [
    'answers',
    'Checking AI answers',
    '核对 AI 回答',
    [
      'AI answers, transcriptions and image descriptions can be wrong or incomplete. A citation shows where to look. Open the source and check names, dates and other important details before acting on a result.',
    ],
    [
      'AI 回答、转录和图像描述可能有误或不完整。引用可以帮助定位原文。请打开来源核对姓名、日期和其他重要信息，再决定是否采用结果。',
    ],
  ],
  [
    'availability',
    'Availability and changes',
    '可用性与变更',
    [
      'The demo and integrations may change or become unavailable. Keep a separate copy of important files and test that you can restore it. These terms do not limit rights that apply to you under applicable law.',
      'You can stop using Memora and disconnect providers at any time. Updates to these terms will appear here with a new date.',
    ],
    [
      '演示和集成功能可能调整或暂停。请另行备份重要文件，并验证备份能否恢复。本条款不限制适用法律赋予你的权利。',
      '你随时可以停止使用 Memora 并断开关联。条款变更后会在此页更新并标明日期。',
    ],
  ],
];

const drawings = {
  privacy: `<g transform="rotate(-9 119 94)">
    <path d="M28 62Q28 53 37 53H86L99 68H189Q197 68 197 76V145H28Z" fill="#ffd43a"/>
    <path d="M54 118V39H161L181 59V119" fill="white"/>
    <path d="M161 39V59H181M74 57H117M74 69H132" />
    <path d="M27 85H201L189 153Q188 159 181 159H37Q30 159 30 151Z" fill="#ffe678"/>
    <path d="M105 115V108A12 12 0 0 1 129 108V115" stroke-width="5"/>
    <rect x="96" y="114" width="42" height="31" rx="6" fill="white"/>
    <circle cx="117" cy="127" r="3" fill="currentColor"/><path d="M117 130V135"/>
  </g>`,
  terms: `<g transform="rotate(-10 117 93)">
    <rect x="53" y="30" width="116" height="137" rx="6" fill="#ffdc42"/>
    <path d="M64 26Q64 22 70 22H153L181 49V149Q181 154 176 154H64Z" fill="white"/>
    <path d="M153 22V49H181M84 49H124M84 68H155M84 82H151M84 96H135"/>
    <path d="M85 132C121 98 97 151 117 129S120 137 141 128"/>
    <path d="M140 119L149 99L200 48Q206 42 214 50Q218 55 213 61L161 113Z" fill="#ffdb3f"/>
    <path d="M149 99L161 113M193 56L206 69M140 119L149 116L144 111Z"/>
  </g>`,
};
const host = 'https://richard202019wang.github.io/Memora/';
const contact = 'https://richard202019wang.github.io/Personal-CV/#contact';
export function policyPages() {
  const pages = {};
  for (const zh of [false, true]) {
    const t = (en, cn) => (zh ? cn : en);
    const home = t('./', './#zh');
    const file = (kind, chinese = zh) => kind + (chinese ? '.zh.html' : '.html');
    for (const [kind, entries] of Object.entries({ privacy, terms })) {
      const privatePage = kind === 'privacy';
      const title = privatePage ? t('Privacy Policy', '隐私政策') : t('Terms of Service', '服务条款');
      const heading = privatePage ? t('Privacy', '隐私') : t('Terms of', '服务');
      const accent = privatePage ? t('Policy', '政策') : t('Service', '条款');
      const intro = privatePage
        ? t(
            'What stays in your browser, what your server stores, and how to disconnect Google and YouTube.',
            '了解哪些内容留在浏览器里、服务器保存哪些数据，以及如何断开 Google 和 YouTube。',
          )
        : t(
            'A guide to using the demo, running your own notebook and connecting services responsibly.',
            '了解演示、私人笔记本和关联服务的使用规则。',
          );
      const sections = [
        ...entries,
        [
          'contact',
          'Contact',
          '联系我们',
          [
            `For questions about this site or these ${privatePage ? 'privacy practices' : 'terms'}, <a href="${contact}">contact Richard Wang</a>. For a private notebook, contact the person who runs your server. Keep notes, passwords and verification codes out of public issues.`,
          ],
          [
            `如对网站或${privatePage ? '隐私做法' : '条款'}有疑问，请<a href="${contact}">联系 Richard Wang</a>。如需处理私人笔记本的问题，请联系服务器管理员。请勿在公开讨论中发布笔记、密码或验证码。`,
          ],
        ],
      ];
      const number = (i) => String(i + 1).padStart(2, '0');
      pages[file(kind)] = `<!doctype html>
<html lang="${t('en', 'zh-CN')}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title} · Memora</title>
  <meta name="description" content="${intro}">
  <meta name="referrer" content="no-referrer">
  <meta name="theme-color" content="#fffdf8">
  <link rel="canonical" href="${host}${file(kind)}">
  <link rel="alternate" hreflang="en" href="${host}${file(kind, false)}">
  <link rel="alternate" hreflang="zh-CN" href="${host}${file(kind, true)}">
  <link rel="icon" href="./mark.svg" type="image/svg+xml">
  <link rel="stylesheet" href="./site.css">
  <link rel="stylesheet" href="./policies.css">
</head>
<body class="policy" id="top">
  <header><div class="frame top">
    <a class="brand" href="${home}"><img width="40" height="40" alt="" src="./mark.svg">Memora</a>
    <div class="end">
      <a class="language" href="./${file(kind, !zh)}" lang="${t('zh-CN', 'en')}"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12H22"/></svg>${t('中文', 'English')}</a>
      <a class="btn dark" href="${home}"><span aria-hidden="true">←</span> ${t('Home', '首页')}</a>
    </div>
  </div></header>
  <main class="frame">
    <div class="policy-intro">
      <div>
        <p class="policy-date">${t('Last updated December 23, 2026', '更新于 2026 年 12 月 23 日')}</p>
        <h1>${heading}${t(' ', '')}<em>${accent}<svg viewBox="0 0 290 33" preserveAspectRatio="none" aria-hidden="true"><path fill="#ffda37" d="M2 22C69 2 196-4 272 9l13 5-7 2 11 6-11-1 7 6C189 13 70 21 6 32l5-5-10 1 9-5Z"/></svg></em></h1>
        <p>${intro}</p>
      </div>
      <svg class="policy-art" viewBox="0 0 245 192" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
        <ellipse cx="127" cy="170" rx="83" ry="7" stroke="none" fill="#f1ead9"/>
        ${drawings[kind]}
        <path d="M29 46L15 34M40 37L34 19M21 57L7 54M219 102Q220 116 233 117Q220 119 219 132Q218 119 205 117Q218 116 219 102Z" fill="#ffdb3f"/>
      </svg>
    </div>
    <div class="policy-reader">
      <nav aria-label="${t('On this page', '本页目录')}">
        <strong>${t('On this page', '本页目录')}</strong>
        ${sections.map(([id, en, cn], i) => `<a href="#${id}"><span>${number(i)}</span>${t(en, cn)}</a>`).join('\n        ')}
      </nav>
      <div class="policy-body">
        ${sections
          .map(
            ([id, en, cn, english, chinese], i) => `<section id="${id}">
          <h2><span aria-hidden="true">${number(i)}</span>${t(en, cn)}</h2>
          ${t(english, chinese)
            .map((text) => '<p>' + text + '</p>')
            .join('\n          ')}
        </section>`,
          )
          .join('\n        ')}
      </div>
    </div>
  </main>
  <footer class="frame">
    <a href="${home}">Memora</a>
    <a href="./${file('privacy')}"${privatePage ? ' aria-current="page"' : ''}>${t('Privacy Policy', '隐私政策')}</a>
    <a href="./${file('terms')}"${privatePage ? '' : ' aria-current="page"'}>${t('Terms of Service', '服务条款')}</a>
    <a href="#top">${t('Back to top', '返回顶部')} ↑</a>
  </footer>
</body>
</html>
`;
    }
  }
  return pages;
}
