import { createRoot } from 'react-dom/client';
import { useState, useEffect, useLayoutEffect } from 'react';
import { session, language, notifyTabs, text, setLanguage, write } from './client';
import type { Session } from './types';
import { YouTube } from './YouTube';
import { Board } from './Board';
import { Auth } from './Auth';
import { Account } from './Account';
import { usePreferences } from './Preferences';
import { Assistant } from './assistant';
import { Connections, useConnections } from './Connections';

type Route = 'youtube' | 'ask' | 'profile' | 'notes' | 'connections' | 'places';
function route(): Route {
  if (location.hash === '#youtube') return 'youtube';
  if (location.hash === '#places') return 'places';
  if (location.hash === '#connections') return 'connections';
  return location.hash === '#ask' ? 'ask' : location.hash === '#profile' ? 'profile' : 'notes';
}

function Notebook({
  user,
  page,
  query,
  clear,
  create,
}: {
  user: Session;
  page: Route;
  query: string;
  clear: () => void;
  create: number;
}) {
  const { form, ...preferences } = usePreferences();
  const connections = useConnections(page === 'connections');
  return (
    <>
      {page === 'youtube' && <YouTube />}
      {page === 'profile' && <Account user={user}>{form}</Account>}
      {page === 'connections' && <Connections {...connections} />}
      <section id="ask-page" hidden={page !== 'ask'}>
        <Assistant {...preferences} />
      </section>
      <Board
        visible={page === 'notes'}
        places={page === 'places'}
        query={query}
        clear={clear}
        create={create}
        providers={connections.items ?? []}
      />
    </>
  );
}

function App() {
  const [user, setUser] = useState<Session>();
  const [locale, change] = useState(language);
  const [failed, error] = useState(false);
  const [query, search] = useState('');
  const [page, navigate] = useState(route);
  const [create, open] = useState(0);
  const username = user?.username;
  const signed = !!username;
  const toggled = () => {
    setLanguage(locale === 'zh' ? 'en' : 'zh');
    change(language);
  };
  const newNote = () => {
    location.hash = '#notes';
    open((n) => n + 1);
  };
  const refresh = async () => {
    setUser(await session());
    notifyTabs();
  };
  async function logout() {
    try {
      if (!(await write('/api/v1/logout', 'POST')).ok) throw new Error();
      notifyTabs();
      location.reload();
    } catch {
      error(true);
    }
  }
  useLayoutEffect(() => {
    document.body.classList.toggle('guest', !signed);
  }, [signed]);
  useEffect(() => {
    session()
      .then(setUser)
      .catch(() => error(true));
    function handle() {
      navigate(route());
      window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', handle);
    return () => window.removeEventListener('hashchange', handle);
  }, []);
  useEffect(() => {
    function focus(e: KeyboardEvent) {
      if (
        signed &&
        page === 'notes' &&
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault();
        document.querySelector<HTMLInputElement>('#library-search')?.select();
      }
    }
    document.addEventListener('keydown', focus);
    return () => document.removeEventListener('keydown', focus);
  }, [page, signed]);
  return (
    <>
      <header>
        <div className="wrap masthead">
          <a className="brand" href="#notes" aria-label="Memora">
            <img src="/assets/mark.svg" width="39" height="39" alt="" />
            Memora
          </a>
          <nav className="notebook-nav">
            <a
              id="notes-link"
              hidden={!signed}
              aria-current={page === 'notes' ? 'page' : false}
              href="#notes"
            >
              <svg
                className="icon"
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.65"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3.5 4h6.2v6.2H3.5zM14 4h6.2v6.2H14zM3.5 14h6.2v6.2H3.5zM14 14h6.2v6.2H14z" />
                <path d="M12 7v13" />
              </svg>
              <span>{text('navNotes')}</span>
            </a>
            <button id="mobile-create" type="button" hidden={!signed} onClick={newNote}>
              <span aria-hidden="true">＋</span>
              <span className="sr-only">{text('shortNew')}</span>
            </button>
            <a id="ask-link" hidden={!signed} aria-current={page === 'ask' ? 'page' : false} href="#ask">
              <svg
                className="icon"
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.65"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M5 17.5a8.5 8.5 0 1 1 4 2.5l-5.5 1L5 17.5ZM8.5 12h.2m3.5 0h.2m3.5 0h.2" />
                <path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
              </svg>
              <span>{text('askNotes')}</span>
            </a>
          </nav>
          <div className="account-actions">
            <label className="search">
              <svg
                viewBox="0 0 24 24"
                className="icon"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M17.7 10.4a7.3 7.3 0 1 1-14.6 0 7.3 7.3 0 1 1 14.6 0M16 16l5 5" />
              </svg>
              <input
                id="library-search"
                value={query}
                onChange={(e) => search(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && !query) e.currentTarget.blur();
                }}
                aria-label={text('searchLibrary')}
                placeholder={text('searchLibrary')}
                type="search"
                autoComplete="off"
                maxLength={200}
              />
            </label>
            <button className="primary" id="new-note" onClick={newNote} type="button">
              <span aria-hidden="true">＋</span> <span>{text('compose')}</span>
            </button>
            <button id="language" onClick={toggled} type="button">
              <svg
                viewBox="0 0 24 24"
                className="icon"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M3 12h18M12 2.5q-8 9.5 0 19 8-9.5 0-19" />
              </svg>
              <span>{text('language')}</span>
            </button>
            <a
              id="account-link"
              hidden={!signed}
              aria-current={page === 'profile' ? 'page' : false}
              href="#profile"
            >
              <span className="monogram" aria-hidden="true">
                {username?.[0].toUpperCase()}
              </span>
              <span id="identity">{username}</span>
              <span className="sr-only">{text('myProfile')}</span>
            </a>
            <button
              hidden={
                (!!user && !username && !user.needsUsername && !user.needsLink && !user.linkBlocked) || !user
              }
              onClick={logout}
              id="logout"
            >
              <svg
                className="icon"
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.65"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M9 4H4v16h5" />
                <path d="M10 12h11m-4-4 4 4-4 4" />
              </svg>
              <span className="sr-only">{text('logout')}</span>
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <aside className="artwork" aria-hidden="true">
          <div>
            <h2>{text('motto')}</h2>
            <p>{text('promise')}</p>
          </div>
        </aside>
        {failed && (
          <p role="alert">
            {text('offline')} <button onClick={() => location.reload()}>{text('refresh')}</button>
          </p>
        )}
        {user ? (
          signed ? (
            <Notebook user={user} page={page} query={query} clear={() => search('')} create={create} />
          ) : (
            <Auth user={user} refresh={refresh} />
          )
        ) : (
          !failed && <p role="status">{text('loading')}</p>
        )}
      </main>
    </>
  );
}

setLanguage(language);
window.addEventListener('storage', (e) => {
  if (e.key === 'memora.session') location.reload();
});
createRoot(document.getElementById('app')!).render(<App />);
if (location.protocol === 'https:' && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('/sw.js').catch(() => {});
