import { useState, useEffect, type FormEvent } from 'react';
import { text, write, read, language } from './client';
import type { Profile, Session } from './types';
import { useCodeTimer } from './hooks';
import { Icon } from './Organizer';

type Storage = { attachmentCount?: number; usedBytes: number; quotaBytes: number; imageCount: number };
function size(bytes: number) {
  const unit = Math.min(3, Math.max(0, Math.floor(Math.log2(bytes || 1) / 10)));
  return (
    (bytes / 1024 ** unit).toLocaleString(language, { maximumFractionDigits: 2 }) +
    ' ' +
    ['B', 'KiB', 'MiB', 'GiB'][unit]
  );
}
function PhotoStorage() {
  const [usage, set] = useState<Storage>();
  const [failed, error] = useState(false);
  const zh = language === 'zh';
  function load() {
    error(false);
    read<Storage>('/api/v1/profile/storage')
      .then(set)
      .catch(() => error(true));
  }
  useEffect(load, []);
  const {
    attachmentCount: n = usage?.imageCount ?? 0,
    quotaBytes: q,
    usedBytes: b,
  } = usage ?? { attachmentCount: 0, quotaBytes: 0, usedBytes: 0 };
  const full = q > 0 && b >= q;
  const count = zh ? n + ' 个原件' : n + (n === 1 ? ' original' : ' originals');
  const limit = !q
    ? zh
      ? '未设置总容量上限'
      : 'No account limit'
    : full
      ? zh
        ? '已达到容量上限'
        : 'Storage limit reached'
      : zh
        ? '剩余 ' + size(q - b)
        : size(q - b) + ' available';
  return (
    <section id="image-storage" aria-labelledby="image-storage-heading">
      <div>
        <h3 id="image-storage-heading">{zh ? '附件存储' : 'Attachment storage'}</h3>
        <span id="image-storage-total">{usage && size(b) + (q ? ' / ' + size(q) : '')}</span>
      </div>
      {q > 0 && (
        <meter
          aria-labelledby="image-storage-heading"
          value={Math.min(q, b)}
          max={q}
          aria-valuetext={size(b) + ' / ' + size(q)}
        />
      )}
      <p role="status" className={failed || full ? 'error' : ''}>
        {failed ? text('offline') : usage ? count + ' · ' + limit : text('loading')}
      </p>
      {failed && (
        <button type="button" onClick={load}>
          {text('refresh')}
        </button>
      )}
    </section>
  );
}
export function Account({ user, children }: { user: Session; children: React.ReactNode }) {
  const [member, setMember] = useState<Profile>();
  const [retry, reload] = useState(0);
  const [failed, error] = useState(false);
  const [editing, edit] = useState(false);
  const [saving, save] = useState(false);
  const [feedback, report] = useState('');
  useEffect(() => {
    let active = true;
    error(false);
    read<Profile>('/api/v1/profile')
      .then((p) => {
        if (active) setMember(p);
      })
      .catch(() => {
        if (active) error(true);
      });
    return () => {
      active = false;
    };
  }, [retry]);
  async function update(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!member || saving) return;
    const data = new FormData(e.currentTarget);
    const displayName = String(data.get('displayName')).trim(),
      bio = String(data.get('bio')).trim();
    if (!displayName) return report('nameRequired');
    save(true);
    try {
      const r = await write('/api/v1/profile', 'PUT', { displayName, bio });
      if (!r.ok) throw new Error();
      setMember((current) => current && { ...current, displayName, bio });
      edit(false);
      report('detailsSaved');
    } catch {
      report('failure');
    } finally {
      save(false);
    }
  }
  return (
    <section id="account-page">
      <a className="back-notes" href="#notes">
        ← {text('heading')}
      </a>
      <div className="profile-heading">
        <h1 tabIndex={-1} autoFocus>
          {text('myProfile')}
        </h1>
        <a className="connections-link" href="#connections">
          <Icon name="link" />
          {language === 'zh' ? '关联账号' : 'Connected accounts'}
        </a>
      </div>
      <p className="subtitle">{text('profileIntro')}</p>
      {!member ? (
        <>
          <p id="account-message" role="status">
            {text(failed ? 'offline' : 'loading')}
          </p>
          {failed && (
            <button id="retry-profile" onClick={() => reload(retry + 1)}>
              {text('refresh')}
            </button>
          )}
        </>
      ) : (
        <div className="account-grid">
          <div>
            <article className="member">
              <div className="member-head">
                <div className="monogram" aria-hidden="true">
                  {Array.from(member.displayName)[0]?.toUpperCase()}
                </div>
                <div>
                  <h2 id="member-name">{member.displayName}</h2>
                  <span id="member-handle">@{member.username}</span>
                </div>
              </div>
              <p id="member-bio">{member.bio}</p>
              {editing ? (
                <form id="edit-details" onSubmit={update}>
                  <label>
                    <span>{text('displayName')}</span>
                    <input
                      autoFocus
                      name="displayName"
                      defaultValue={member.displayName}
                      required
                      maxLength={60}
                      autoComplete="nickname"
                    />
                  </label>
                  <label>
                    <span>{text('biography')}</span>
                    <textarea name="bio" rows={3} maxLength={240} defaultValue={member.bio} />
                  </label>
                  <div className="actions">
                    <button
                      id="discard-details"
                      type="button"
                      disabled={saving}
                      onClick={() => edit(false)}
                    >
                      {text('cancel')}
                    </button>
                    <button type="submit" className="primary" disabled={saving}>
                      {text('update')}
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  id="edit-profile"
                  type="button"
                  onClick={() => {
                    edit(true);
                    report('');
                  }}
                >
                  {text('editProfile')}
                </button>
              )}
              <p id="details-status" role="status" className={feedback === 'detailsSaved' ? '' : 'error'}>
                {text(feedback)}
              </p>
              <dl>
                <div>
                  <dt>{text('email')}</dt>
                  <dd id="member-email">{member.email || text('notSet')}</dd>
                </div>
                <div>
                  <dt>{text('noteCount')}</dt>
                  <dd id="member-count">{member.noteCount.toLocaleString(language)}</dd>
                </div>
              </dl>
              {children}
              <PhotoStorage />
            </article>
          </div>
          <Security
            member={member}
            mail={user.mailMode !== 'disabled'}
            saved={() => setMember((current) => current && { ...current, hasPassword: true })}
          />
        </div>
      )}
    </section>
  );
}

function Security({ member, mail, saved }: { member: Profile; mail: boolean; saved: () => void }) {
  const [viaCode, toggle] = useState(!member.hasPassword);
  const [busy, wait] = useState(false);
  const [status, report] = useState('');
  const timer = useCodeTimer();
  const unavailable = viaCode && (!member.verified || !mail);
  const title = text(member.hasPassword ? 'changePassword' : 'setPassword');
  async function send() {
    wait(true);
    try {
      const result = await write('/api/v1/profile/password-codes', 'POST', {});
      report(result.ok ? 'sent' : result.status === 429 ? 'limited' : 'deliveryError');
      if (result.ok) {
        timer.start();
        document.getElementById('password-code')?.focus();
      }
    } catch {
      report('offline');
    } finally {
      wait(false);
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const { password, confirmation, code, currentPassword } = Object.fromEntries(new FormData(form));
    if (password !== confirmation) return report('mismatch');
    wait(true);
    try {
      const result = await write('/api/v1/profile/password', 'PUT', {
        password,
        ...(viaCode ? { code } : { currentPassword }),
      });
      if (!result.ok)
        return report(
          (
            {
              400: 'passwordRules',
              409: 'differentPassword',
              422: viaCode ? 'badCode' : 'wrongCurrent',
              429: 'limited',
            } as Record<number, string>
          )[result.status] || 'failure',
        );
      form.reset();
      toggle(false);
      saved();
      report('passwordSaved');
    } catch {
      report('offline');
    } finally {
      wait(false);
    }
  }
  return (
    <article className="security">
      <h2>{text('security')}</h2>
      <dl>
        <div>
          <dt>Google</dt>
          <dd id="google-state" className={member.googleLinked ? 'active' : ''}>
            {text(member.googleLinked ? 'connected' : 'unlinked')}
          </dd>
        </div>
        <div>
          <dt>{text('localPassword')}</dt>
          <dd id="password-state" className={member.hasPassword ? 'active' : ''}>
            {text(member.hasPassword ? 'enabled' : 'notSet')}
          </dd>
        </div>
      </dl>
      <form id="password-form" onSubmit={submit}>
        <h3 id="password-heading">{title}</h3>
        <p id="password-guide">
          {unavailable
            ? text('disabled')
            : viaCode
              ? text('confirmEmail') + ' ' + member.email
              : text('passwordGuide')}
        </p>
        <input name="username" autoComplete="username" hidden readOnly value={member.username} />
        {viaCode ? (
          <div id="account-code">
            <label htmlFor="password-code">{text('code')}</label>
            <div className="verify-row">
              <input
                id="password-code"
                name="code"
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={6}
                pattern="[0-9]{6}"
                required
              />
              <button
                type="button"
                id="password-send"
                onClick={send}
                disabled={busy || unavailable || !!timer.seconds}
              >
                {timer.seconds ? timer.seconds + 's' : text('send')}
              </button>
            </div>
          </div>
        ) : (
          <label id="existing-password">
            <span>{text('currentPassword')}</span>
            <input
              type="password"
              name="currentPassword"
              required
              autoComplete="current-password"
              maxLength={128}
            />
          </label>
        )}
        {mail && member.verified && member.hasPassword && (
          <button
            type="button"
            id="toggle-proof"
            disabled={busy}
            onClick={() => {
              toggle(!viaCode);
              report('');
            }}
          >
            {text(viaCode ? 'useCurrent' : 'useCode')}
          </button>
        )}
        <label>
          <span>{text('newPassword')}</span>
          <input
            type="password"
            name="password"
            required
            minLength={15}
            maxLength={128}
            autoComplete="new-password"
            aria-describedby="password-help"
          />
        </label>
        <label>
          <span>{text('repeat')}</span>
          <input
            type="password"
            name="confirmation"
            autoComplete="new-password"
            required
            minLength={15}
            maxLength={128}
          />
        </label>
        <p id="password-help">{text('passwordHelp')}</p>
        <p
          role="status"
          id="password-feedback"
          className={['sent', 'passwordSaved'].includes(status) ? '' : 'error'}
        >
          {text(status)}
        </p>
        <button className="primary" type="submit" disabled={busy || unavailable}>
          {title}
        </button>
      </form>
    </article>
  );
}
