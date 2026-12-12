// Phase 7 · Run against a disposable PostgreSQL + Mailpit preview only.
// From the repository root, use the setup in scripts/e2e/README.md, then run
// node scripts/e2e/benchmark-index.cjs before and after an indexer change.
// This measures ingestion and index readiness, not retrieval quality or LLM latency.
const assert = require('node:assert/strict');
const {setTimeout: delay} = require('node:timers/promises');
const {client} = require('./support.cjs');

async function benchmark() {
  const user = await client();
  try {
    await user.register();
    const drafts = Array.from({length: 18}, (_, i) => ({
      title: 'Workshop log ' + (i + 1),
      content: 'I put the samples from session ' + (i + 1) + ' in drawer ' + (i + 20) + '.'
    }));
    const started = performance.now();
    const saved = await Promise.all(drafts.map(note => user.api('memories', 'POST', note, 201)));
    const committed = performance.now();
    const ids = saved.map(note => note.id);
    assert.equal(new Set(ids).size, drafts.length);
    for (const [i, note] of saved.entries()) {
      assert.equal(note.title, drafts[i].title);
      assert.equal(note.content, drafts[i].content);
    }
    const ready = async id => (await user.api('assistant/readiness/' + id)).status === 'ready';
    // Poll only the largest ID. Asking a question would itself trigger indexing.
    // Concurrent commits can finish out of order, so verify every record once it is ready.
    const pollMs = 100;
    const wait = async id => {
      while (!(await ready(id))) {
        assert.ok(performance.now() - started < 90000, 'Timed out waiting for note indexing');
        await delay(pollMs);
      }
    };
    await wait(Math.max(...ids));
    const tailReady = performance.now();
    for (const id of ids) await wait(id);
    const allReady = performance.now();
    console.log(JSON.stringify({
      saved: saved.length, ready: ids.length, pollMs,
      saveMs: Math.round(committed - started),
      lastIdReadyMs: Math.round(tailReady - started),
      verifiedAllMs: Math.round(allReady - started),
      afterSavesMs: Math.round(allReady - committed)
    }));
  } finally {
    await user.http.dispose();
  }
}

benchmark().catch(error => { console.error(error); process.exitCode = 1; });
