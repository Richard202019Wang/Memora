import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openGitHub } from '../providers/github.mjs';

function repo(id) {
  return { id, private:false, full_name:'example/item-' + id, html_url:'https://github.com/example/item-' + id,
    description:'Example', language:'Java', topics:['api'] };
}
const mock = (page, profile = {login:'Example',id:987}) => async (url, options) => {
  const u = new URL(url);
  assert.equal(u.origin,'https://api.github.com');
  assert.equal(options.headers.Authorization,undefined);
  assert.equal(options.redirect,'error');
  return Response.json(u.search ? page(Number(u.searchParams.get('page'))) : profile);
};
test('GitHub reads public repositories across pages using their stable numeric IDs', async () => {
  const source = await openGitHub({username:'example',fetchPage:mock(page => page===1 ?
    Array.from({length:100},(_,i)=>repo(i+1)) : [repo(101)])});
  const list = await source.list({full:true,known:new Set()});
  assert.equal(list.expected,101);
  assert.equal(list.complete,true);
  const item = await source.read(list.items.at(-1));
  assert.equal(item.id,'101');
  assert.match(item.body,/Java/);
  await source.close();
});
test('private, spoofed and repeated repositories are rejected', async () => {
  for (const extra of [{private:true},{html_url:'https://other.invalid'},{id:0},{}]) {
    const source=await openGitHub({username:'example',fetchPage:mock(()=>[repo(2),{...repo(2),...extra}])});
    await assert.rejects(source.list({full:true,known:new Set()}));
  }
});
test('a changed login or failed request cannot look like an empty star list', async () => {
  await assert.rejects(openGitHub({username:'example',fetchPage:mock(()=>[],{login:'wrong',id:987})}));
  await assert.rejects(openGitHub({username:'example',fetchPage:async()=>new Response(null,{status:403})}));
  await assert.rejects(openGitHub({username:'example/../api',fetchPage:mock(()=>[])}));
});
