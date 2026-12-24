import { createHash } from 'node:crypto';

// Use only public metadata. A renamed or recycled username must not silently
// switch which GitHub account is mapped to the current notebook.
export async function openGitHub({ username, signal, fetchPage = fetch }) {
  if (!/^[a-z0-9][a-z0-9-]{0,38}$/i.test(username)) throw new Error('Invalid GitHub username');
  const root = 'https://api.github.com/users/' + username;
  async function get(suffix) {
    const timeout = AbortSignal.timeout(20_000);
    const response = await fetchPage(root + suffix, {
      headers: { Accept:'application/vnd.github+json', 'User-Agent':'Memora-local-connector' },
      redirect: 'error', signal:signal ? AbortSignal.any([signal,timeout]) : timeout
    });
    if (!response.ok) throw Object.assign(new Error('GitHub request declined'), {status:response.status});
    return response.json();
  }
  const profile = await get('');
  if (profile.login?.toLowerCase() !== username.toLowerCase() || !Number.isSafeInteger(profile.id) || profile.id < 1) {
    throw new Error('Unexpected GitHub account');
  }
  const stars = new Map();
  return {
    account: createHash('sha256').update('github:' + profile.id).digest('hex'),
    async list({known, full}) {
      let complete = false, exhausted = false;
      for (let page = 1; page <= 40; page++) {
        const rows = await get('/starred?sort=created&direction=desc&per_page=100&page=' + page);
        if (!Array.isArray(rows)) throw new Error('Invalid list');
        for (const repo of rows) {
          const id = String(repo.id);
          const name = repo.full_name;
          if (repo.private !== false || !Number.isSafeInteger(repo.id) || repo.id < 1
              || !/^[\w-]{1,39}\/[\w.-]{1,100}$/.test(name)
              || repo.html_url !== 'https://github.com/' + name || stars.has(id)) {
            throw new Error('Unexpected or repeated repository');
          }
          const body = [repo.description,repo.language,repo.topics?.join(', '),repo.html_url].filter(Boolean).join('\n');
          stars.set(id,{id, title:name.slice(0,120), author:name.split('/')[0],
            body, url:repo.html_url, kind:'link', images:[]});
        }
        if (rows.length < 100) { exhausted = true; complete = true; break; }
        if (!full && rows.slice(-20).every(r => known.has(String(r.id)))) { complete = true; break; }
      }
      return {items:Array.from(stars.keys(), id => ({id})), expected:exhausted ? stars.size : null, complete};
    },
    async read({id}) {
      if (!stars.has(id)) throw new Error('Unknown repository');
      return stars.get(id);
    },
    async close() { stars.clear(); }
  };
}
