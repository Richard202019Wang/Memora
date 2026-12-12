// Ask the disposable service a synthetic question and print its anonymous trace ID.
const assert = require('node:assert/strict');
const {client,base,origin} = require('./support.cjs');
assert.equal(origin,'http://127.0.0.1:18150');
async function run() {
  const user=await client();
  try {
    await user.register();
    const note=await user.api('memories','POST',{title:'Workshop',content:'The workshop begins at 11 am.'},201);
    await user.ready([note.id]);
    const session=await user.session();
    const answer=await user.http.post(base+'assistant',{headers:{'X-CSRF-TOKEN':session.csrfToken},
      data:{question:'What time is the workshop?',language:'en'},timeout:90000});
    assert.equal(answer.status(),200);
    const id=answer.headers()['x-memora-trace'];
    if (answer.headers()['x-memora-tracing'] === 'enabled') {
      assert.match(id, /^(?!0{32}$)[a-f0-9]{32}$/);
    } else {
      assert.ok(!process.argv.includes('--require-tracing'), 'Enable tracing on the preview server');
      assert.match(id, /^[a-f0-9-]{36}$/);
    }
    assert.deepEqual((await answer.json()).findings.map(x=>x.source.id),[note.id]);
    console.log(id);
  } finally { await user.http.dispose(); }
}
run().catch(err=>{console.error(err);process.exitCode=1;});
