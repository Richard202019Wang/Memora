// Synthetic attachment references in the disposable preview only.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {client,base,origin} = require('./support.cjs');
assert.equal(origin,'http://127.0.0.1:18150');

async function verify(){
  const a=await client(), b=await client();
  try {
    await a.register(); await b.register();
    const data=readFileSync(resolve(__dirname,'../../memora-server/src/main/resources/static/assets/memora-192.png'));
    async function save(user,title) {
      const {csrfToken}=await user.session();
      const response=await user.http.post(base+'memories',{headers:{'X-CSRF-TOKEN':csrfToken},
        multipart:{title,content:'Copy',image:{name:'logo.png',mimeType:'image/png',buffer:data}}});
      assert.equal(response.status(),201);
      return (await response.json()).id;
    }
    const first=await save(a,'First'), second=await save(a,'Second'), independent=await save(b,'Third');
    assert.notEqual(first,second);
    async function usage(user,count){
      const {imageCount,usedBytes}=await user.api('profile/storage');
      assert.equal(imageCount,count); assert.equal(usedBytes,data.length*count);
    }
    await usage(a,1); await usage(b,1);
    await a.api('memories/'+first,'DELETE',undefined,204);
    await usage(a,1);
    assert.deepEqual(await (await a.http.get(base+'memories/'+second+'/image')).body(),data);
    await a.api('memories/'+second,'DELETE',undefined,204);
    await usage(a,0); await usage(b,1);
    assert.deepEqual(await (await b.http.get(base+'memories/'+independent+'/image')).body(),data);
    console.log('PASS one shared original, distinct note IDs, last-reference release and separate owner bytes.');
  } finally { await a.http.dispose();await b.http.dispose(); }
}
verify().catch(error=>{console.error(error);process.exitCode=1;});
