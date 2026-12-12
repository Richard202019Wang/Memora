import { useState, type FormEvent } from 'react';
import { text, write, notifyTabs } from './client';
import type { Session } from './types';
import { useCodeTimer } from './hooks';

type Mode = 'reset' | 'register' | 'login';
export function Auth({ user, refresh }: { user: Session; refresh: () => Promise<void> }) {
  const [mode, setMode] = useState<Mode>('login');
  const reset = mode === 'reset',
    register = mode === 'register',
    verify = reset || register;
  const [status, setStatus] = useState(
    new URLSearchParams(location.search).get('login') === 'failed' ? 'socialError' : '',
  );
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const timer = useCodeTimer();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const { mailMode, providers, needsLink, linkBlocked, needsUsername } = user;
  function change(next: Mode, message = '', identifier = '') {
    setMode(next);
    setStatus(message);
    timer.reset();
    setEmail(next === 'reset' && username.includes('@') ? username : '');
    setUsername(identifier);
  }
  async function send() {
    const field = document.querySelector<HTMLInputElement>('#verification input[type=email]');
    if (!needsLink && !field?.reportValidity()) return;
    setSending(true);
    setStatus('');
    try {
      const path = needsLink ? 'google-link-codes' : reset ? 'reset-codes' : 'registration-codes';
      const res = await write('/api/v1/' + path, 'POST', needsLink ? {} : { email: field?.value });
      if (res.ok) timer.start();
      setStatus(res.ok ? (reset ? 'resetSent' : 'sent') : res.status === 429 ? 'limited' : 'deliveryError');
    } catch {
      setStatus('offline');
    } finally {
      setSending(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true);
    setStatus('');
    try {
      if (needsUsername || needsLink) {
        const res = await write(
          '/api/v1/' + (needsUsername ? 'google-profile' : 'google-link'),
          'POST',
          fields,
        );
        if (!res.ok) {
          if (res.status === 409 && needsLink) return location.reload();
          if (res.status === 409) await refresh();
          return setStatus(
            (
              { 400: 'nameRules', 409: 'nameTaken', 422: 'badCode', 429: 'limited' } as Record<number, string>
            )[res.status] || 'failure',
          );
        }
      } else {
        if (verify) {
          if (fields.password !== fields.confirmation) return setStatus('mismatch');
          delete fields.confirmation;
          const res = await write('/api/v1/' + (reset ? 'password-reset' : 'accounts'), 'POST', fields);
          if (!res.ok) {
            if (res.status === 409 && (await res.text()) === 'email_taken')
              return change('login', 'emailTaken', fields.email);
            return setStatus(
              (
                { 400: reset ? 'weak' : 'rules', 409: 'conflict', 422: 'badCode', 429: 'limited' } as Record<
                  number,
                  string
                >
              )[res.status] || 'failure',
            );
          }
          if (reset) {
            notifyTabs();
            change('login', 'resetDone', fields.email);
            return;
          }
          change('login', '', username);
        }
        const login = await write(
          '/api/v1/login',
          'POST',
          new URLSearchParams({ username: fields.username, password: fields.password }),
        );
        if (!login.ok) return setStatus(login.status === 429 ? 'limited' : 'invalid');
      }
      await refresh();
    } catch {
      setStatus('offline');
    } finally {
      setBusy(false);
    }
  }
  const sendButton = (
    <button
      type="button"
      id={needsLink ? 'link-send' : 'send-code'}
      onClick={send}
      disabled={busy || sending || timer.seconds > 0 || mailMode === 'disabled'}
    >
      {timer.seconds ? timer.seconds + 's' : text('send')}
    </button>
  );
  const codeField = (
    <label>
      <span>{text('code')}</span>
      <span className="verify-row">
        <input
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
        />
        {sendButton}
      </span>
    </label>
  );
  const pattern = '[A-Za-z0-9._\\-]{3,40}';
  if (needsUsername)
    return (
      <section id="onboarding">
        <h1>{text('chooseName')}</h1>
        <form id="profile" onSubmit={submit}>
          <label>
            <span>{text('username')}</span>
            <input
              name="username"
              autoComplete="username"
              autoFocus
              required
              minLength={3}
              maxLength={40}
              pattern={pattern}
              aria-describedby="name-rules"
            />
          </label>
          <p id="name-rules">{text('nameRules')}</p>
          <p id="name-error" role="alert">
            {text(status)}
          </p>
          <button disabled={busy} type="submit" className="primary">
            {text('continue')}
          </button>
        </form>
      </section>
    );
  if (needsLink || linkBlocked)
    return (
      <section id="link-account">
        <h1>{text('linkTitle')}</h1>
        {linkBlocked ? (
          <p id="blocked">{text('blocked')}</p>
        ) : (
          <form id="link-form" onSubmit={submit}>
            <p>{text('linkInfo')}</p>
            {codeField}
            <p id="link-status" role="alert">
              {text(mailMode === 'disabled' ? 'disabled' : status)}
            </p>
            <button type="submit" disabled={busy} className="primary">
              {text('link')}
            </button>
          </form>
        )}
      </section>
    );
  return (
    <section id="access">
      <h1 id="auth-title">{text(verify ? mode : 'welcome')}</h1>
      <p id="auth-intro">{text(reset ? 'resetCopy' : register ? 'signUpCopy' : 'signInCopy')}</p>
      <form id="credentials" key={mode} onSubmit={submit}>
        {!reset && (
          <label id="login-name">
            <span>{text(register ? 'username' : 'identifier')}</span>
            <input
              name="username"
              autoComplete="username"
              required
              maxLength={register ? 40 : 254}
              pattern={register ? pattern : undefined}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>
        )}
        {verify && (
          <fieldset id="verification">
            <label>
              <span>{text('email')}</span>
              <input
                type="email"
                name="email"
                autoComplete="email"
                required
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                pattern={mailMode === 'preview' ? '.+@example[.]test' : undefined}
              />
            </label>
            <p id="mail-info">
              {mailMode !== 'smtp' && text(mailMode)}
              {mailMode === 'preview' && (
                <>
                  {' '}
                  <a href="http://127.0.0.1:18025/" target="_blank" rel="noopener noreferrer">
                    {text('inbox')}
                  </a>
                </>
              )}
            </p>
            {codeField}
          </fieldset>
        )}
        <label>
          <span>{text(reset ? 'newPassword' : 'password')}</span>
          <input
            name="password"
            type="password"
            autoComplete={verify ? 'new-password' : 'current-password'}
            required
            minLength={verify ? 15 : 8}
            maxLength={128}
          />
        </label>
        {verify && (
          <>
            <label id="repeat">
              <span>{text('repeat')}</span>
              <input
                name="confirmation"
                type="password"
                autoComplete="new-password"
                required
                maxLength={128}
              />
            </label>
            <p id="rules">{text(reset ? 'resetRules' : 'rules')}</p>
          </>
        )}
        <p id="auth-status" role="alert">
          {text(status)}
        </p>
        <button className="primary" id="submit-auth" type="submit" disabled={busy}>
          {text(mode)}
        </button>
        {!verify && (
          <button type="button" id="forgot" disabled={busy} onClick={() => change('reset')}>
            {text('forgot')}
          </button>
        )}
        <button
          id="switch-auth"
          type="button"
          disabled={sending || busy}
          onClick={() => change(verify ? 'login' : 'register')}
        >
          {text(reset ? 'back' : register ? 'switchLogin' : 'switchRegister')}
        </button>
        {!reset && providers?.google && (
          <div id="providers">
            <p>{text('or')}</p>
            <a href={providers.google}>{text('google')}</a>
          </div>
        )}
      </form>
    </section>
  );
}
