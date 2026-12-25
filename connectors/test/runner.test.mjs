import test from 'node:test';
import assert from 'node:assert/strict';
import { synchronize } from '../runner.mjs';

function setup({ size = 32, issue, work = {} } = {}) {
  const receipts = new Set(), reads = [], results = [];
  let closed = 0;
  const request = async (action, data) => {
    switch (action) {
      case 'poll': return {run: 'one', interactive: true, full: true, ...work};
      case 'known': return [...receipts];
      case 'item': {
        const meta = JSON.parse(await data.get('item').text());
        assert.equal(meta.account,'bound');
        assert.equal(meta.images,data.getAll('images').length);
        assert.equal(meta.privateField,undefined);
        receipts.add(meta.id);
        return {created:true};
      }
      case 'finish': results.push(data); return;
      default: assert.fail('Unexpected request');
    }
  };
  return {
    request, receipts, reads, results, closed: () => closed,
    open: async () => ({
      account:'bound',
      async list() {
        return {expected:size+1,complete:false,items:Array.from({length:size},(_,i)=>({id:String(size-i)}))};
      },
      async read({id}) {
        reads.push(id);
        if (issue?.(id)) throw Object.assign(new Error(),{code:issue(id)});
        return {id,privateField:'private',images:[{type:'image/png',bytes:Buffer.alloc(1)}]};
      },
      async close() { closed++; }
    })
  };
}

test('first sync, partial coverage, >20 new records, stable order and replay',async () => {
  const fake = setup();
  const first = await synchronize(fake);
  assert.equal(first.created,32);
  assert.equal(first.status,'partial');
  assert.equal(fake.reads[0],'1');
  const replay = await synchronize(fake);
  assert.equal(replay.skipped,32);
  assert.equal(replay.created,0);
  assert.equal(fake.reads.length,32);
  assert.equal(fake.closed(),2);
});

test('manual verification pauses immediately and a replacement run resumes at the missing item',async () => {
  let paused=true;
  const fake = setup({issue: id => paused && id==='4' && 'verification'});
  assert.equal((await synchronize(fake)).status,'verification');
  assert.equal(fake.receipts.size,3);
  paused=false;
  assert.equal((await synchronize(fake)).skipped,3);
  assert.equal(fake.reads[4],'4');
  assert.equal(fake.receipts.size,32);
});

test('wrong owner does not list or import any records',async () => {
  const fake=setup({work:{account:'different'}});
  assert.equal((await synchronize(fake)).status,'wrong-account');
  assert.equal(fake.reads.length,0);
  assert.equal(fake.closed(),1);
});

test('a failed gallery has no receipt, three consecutive failures pause the run',async () => {
  const fake=setup({issue:id => ['3','6','7','8'].includes(id) && 'incomplete'});
  const result=await synchronize(fake);
  assert.equal(result.status,'error');
  assert.equal(result.failed,4);
  assert.equal(fake.receipts.has('3'),false);
  assert.equal(fake.reads.length,8);
});

test('a lost acknowledgement never recreates an already committed note',async () => {
  const fake=setup();
  const request=async (...args) => {
    const ok=await fake.request(...args);
    if (args[0]==='item') throw new Error();
    return ok;
  };
  assert.equal((await synchronize({...fake,request})).status,'error');
  const recovered=await synchronize(fake);
  assert.equal(recovered.skipped,1);
  assert.equal(recovered.created,31);
});

test('idle polling must not open a browser',async () => {
  assert.equal(await synchronize({request:async () => null,open:()=>assert.fail()}),null);
});

test('only transient transport failures invite an automatic retry', async () => {
  for (const [detail, status] of [
    [{cause:{code:'ECONNRESET'}}, 'network'], [{name:'TimeoutError'}, 'network'],
    [{status:503}, 'network'], [{status:403}, 'error'], [{code:'limit'}, 'verification'],
    [{code:'login'}, 'login'], [{code:'wrong-account'}, 'wrong-account']
  ]) {
    const f = setup();
    const open = async () => { throw Object.assign(new Error('private payload'), detail); };
    await synchronize({request:f.request, open});
    assert.equal(f.results[0].status,status);
    assert.ok(!JSON.stringify(f.results).includes('private payload'));
  }
});
