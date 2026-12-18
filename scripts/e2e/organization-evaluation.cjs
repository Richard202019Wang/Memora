'use strict';
// Use synthetic accounts on a disposable instance with the JVM in America/Toronto.
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { client } = require('./support.cjs');
const groups = require('./organization-cases.json');

async function measure(rows, batch) {
  const user = await client();
  try {
    await user.register();
    const ids = [];
    for (const [title, content] of rows) {
      const note = await user.api('memories', 'POST', { title, content }, 201);
      ids.push(note.id);
    }
    const until = Date.now() + 240000;
    let notes;
    do {
      await delay(1500);
      notes = (await user.api('memories/browse')).notes;
    } while (!notes.every((n) => n.organized) && Date.now() < until);
    assert.equal(notes.filter((n) => n.organized).length, rows.length, 'Organization did not finish');
    const reminders = await user.api('reminders');
    const result = { batch, samples: rows.length, types: 0, expected: 0, matched: 0, extra: 0 };
    for (const [i, id] of ids.entries()) {
      const note = notes.find((n) => n.id === id);
      const [, , type, due] = rows[i];
      const observed = reminders.filter((r) => r.memoryId === id).map((r) => r.dueAt);
      result.types += Number(type === note.purpose);
      result.expected += due.length;
      result.matched += due.filter((d) => observed.includes(d)).length;
      result.extra += observed.filter((d) => !due.includes(d)).length;
      if (type !== note.purpose || observed.join() !== due.join())
        console.log({ batch, row: i + 1, expected: type, actual: note.purpose, due, observed });
    }
    console.log(result);
  } finally {
    await user.http.dispose();
  }
}

(async () => {
  for (const [i, group] of groups.entries()) await measure(group, i + 1);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
