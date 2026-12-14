import { createRoot } from 'react-dom/client';
import { useState, useEffect } from 'react';
import { Brand, Locale, Icon, repo, useCopy } from './ui';
import { Hero, Benefits, Stepper, Source } from './Story';
import type { Entry } from './examples';
import './site.css';
import { Demo } from './Demo';

function Engineering() {
  const t = useCopy();
  return (
    <section className="technical" id="engineering">
      <div className="frame">
        <h2>{t('Inside Memora', '技术实现')}</h2>
        <div className="reads">
          {[
            [
              t('The web client', '网页客户端'),
              t(
                'React and TypeScript handle streaming answers, citations, and edits.',
                'React 和 TypeScript 实现流式回答、引用和笔记编辑。',
              ),
              'web',
            ],
            [
              t('The API', '后端服务'),
              t(
                'Spring Boot and PostgreSQL keep each account’s notes and files separate.',
                'Spring Boot 和 PostgreSQL 隔离每个账户的笔记与文件。',
              ),
              'docs/api.md',
            ],
            [
              t('The AI pipeline', 'AI 问答流程'),
              t(
                'Compare three evidence readers across 162 bilingual questions.',
                '用 162 道中英文问题比较三种证据筛选方案。',
              ),
              'docs/phase-3-recall.md',
            ],
            [
              t('Infrastructure', '基础设施'),
              t(
                'Follow a request through local services with OpenTelemetry and Tempo.',
                '结合 OpenTelemetry 和 Tempo 查看请求在各服务的耗时。',
              ),
              'docs/tracing.md',
            ],
          ].map(([title, copy, path]) => (
            <a key={path} href={repo + '/tree/main/' + path}>
              <h3>
                {title}
                <Icon name="out" />
              </h3>
              <p>{copy}</p>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
function Site({ zh, toggle }: { zh: boolean; toggle: () => void }) {
  const t = useCopy(),
    [show, setShow] = useState(false),
    [note, read] = useState<Entry>();
  const links = [
    ['#home', t('Overview', '概览')],
    ['#how', t('How it works', '使用流程')],
    ['#engineering', t('Engineering', '技术实现')],
  ];
  const [active, highlight] = useState(0);
  useEffect(() => {
    document.documentElement.lang = zh ? 'zh-CN' : 'en';
    document.title = t('Memora — A private AI notebook', 'Memora — 私人 AI 笔记本');
  }, [zh]);
  useEffect(() => {
    const update = () =>
      highlight(
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4 ||
          document.getElementById('engineering')!.getBoundingClientRect().top <= 140
          ? 2
          : document.getElementById('how')!.getBoundingClientRect().top <= 140
            ? 1
            : 0,
      );
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShow(false);
    };
    window.addEventListener('keydown', escape);
    window.addEventListener('scroll', update);
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
    update();
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('keydown', escape);
    };
  }, []);
  const local = location.hostname === '127.0.0.1';
  return (
    <div id="home">
      <header>
        <div className="frame top">
          <Brand />
          <nav id="nav" className={show ? 'show' : ''}>
            {links.map(([url, label], i) => (
              <a
                key={url}
                href={url}
                aria-current={active === i ? 'location' : undefined}
                onClick={() => setShow(false)}
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="end">
            <button className="language" onClick={toggle}>
              <Icon name="globe" size={17} />
              {t('中文', 'English')}
            </button>
            <a className="btn dark" href={local ? 'http://127.0.0.1:8080/' : repo + '#quick-start'}>
              {local ? t('Open app', '打开应用') : t('Get started', '快速开始')}
              <Icon name="out" size={16} />
            </a>
            <button
              className="menu"
              aria-expanded={show}
              aria-controls="nav"
              aria-label={t('Menu', '菜单')}
              onClick={() => setShow(!show)}
            >
              <Icon name={show ? 'x' : 'menu'} size={23} />
            </button>
          </div>
        </div>
      </header>
      <main>
        <Hero open={read} />
        <Benefits />
        <Stepper open={read} />
        <Engineering />
      </main>
      <footer className="frame">
        <Brand />
        <span>
          {t('Built by ', '开发者 ')}
          <a href="https://github.com/Richard202019Wang">Richard Wang</a>
        </span>
        <a href="./credits.txt">{t('Credits', '致谢')}</a>
        <a href={repo}>
          <Icon name="github" /> GitHub <Icon name="out" size={15} />
        </a>
      </footer>
      {note && <Source note={note} close={() => read(undefined)} />}
    </div>
  );
}
function Showcase() {
  const [zh, change] = useState(false);
  const [demo, enter] = useState(location.hash === '#demo');
  useEffect(() => {
    const route = () => enter(location.hash === '#demo');
    window.addEventListener('hashchange', route);
    return () => window.removeEventListener('hashchange', route);
  }, []);
  const Screen = demo ? Demo : Site;
  return (
    <Locale.Provider value={zh}>
      <Screen zh={zh} toggle={() => change(!zh)} />
    </Locale.Provider>
  );
}
createRoot(document.querySelector('#root')!).render(<Showcase />);
