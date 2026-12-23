import { asset } from './assets';
import { createRoot } from 'react-dom/client';
import { useState, useEffect } from 'react';
import { Brand, Locale, Icon, repo, useCopy } from './ui';
import { Hero, Benefits, Stepper, Source } from './Story';
import type { Entry } from './examples';
import './site.css';
import { Demo } from './Demo';

import { Engineering } from './Engineering';
function Site({ zh, toggle }: { zh: boolean; toggle: () => void }) {
  const t = useCopy(),
    [show, setShow] = useState(false),
    [note, read] = useState<Entry>();
  const links = [
    ['#home', t('Overview', '概览')],
    ['#how', t('How it works', '使用流程')],
    ['#engineering', t('Engineering', '技术实现')],
    ['#benchmarks', t('Benchmarks', '评测')],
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
          document.getElementById('benchmarks')!.getBoundingClientRect().top <= 140
          ? 3
          : document.getElementById('engineering')!.getBoundingClientRect().top <= 140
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
  const policyBase = location.protocol === 'file:' ? 'https://richard202019wang.github.io/Memora/' : './';
  const suffix = zh ? '.zh.html' : '.html';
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
        <a href={asset('credits.txt')} download="Memora-credits.txt">
          {t('Credits', '致谢')}
        </a>
        <div className="policy-links">
          <a href={policyBase + 'privacy' + suffix}>{t('Privacy Policy', '隐私政策')}</a>
          <a href={policyBase + 'terms' + suffix}>{t('Terms of Service', '服务条款')}</a>
        </div>
        <a href={repo}>
          <Icon name="github" /> GitHub <Icon name="out" size={15} />
        </a>
      </footer>
      {note && <Source note={note} close={() => read(undefined)} />}
    </div>
  );
}
function Showcase() {
  const [zh, change] = useState(location.hash === '#zh');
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
