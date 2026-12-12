// Real TLS, local Mailpit and disposable preview only. No system trust changes.
const {strict:assert} = require('node:assert');
const {chromium} = require('playwright-core');
const {X509Certificate,createHash} = require('node:crypto');
const fs = require('node:fs'), path = require('node:path'), https = require('node:https');
const {identity,waitForCode,client,origin} = require('./support.cjs');
const home = path.join(__dirname,'../../.memora-phone/preview');
const read = name => fs.readFileSync(path.join(home,name));
const host = read('address').toString();
assert.ok(host.endsWith(':18443'));
assert.equal(origin,'http://127.0.0.1:18150');
const ca = new X509Certificate(read('Memora.cer'));
const leaf = new X509Certificate(read('device.pem'));
const pin = createHash('sha256').update(leaf.publicKey.export({format:'der',type:'spki'})).digest('base64');
const url = 'https://' + host;
const code = read('connect.html').toString().match(/id="code">([0-9]{12})</)[1];
async function check() {
  await new Promise((resolve,reject) => {
    https.get(url+'/api/v1/session', {ca:ca.toString()}, r=>{
      assert.ok(r.socket.authorized);
      assert.equal(r.statusCode,401);
      r.resume();
      resolve();
    }).on('error',reject);
  });
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--ignore-certificate-errors-spki-list='+pin]});
  const account=identity();
  const other=await client();
  try{
    await other.api('registration-codes','POST',{email:account.email},202);
    await other.api('accounts','POST',{...account,code:await waitForCode(account.email)},201);
    const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const page=await ctx.newPage();
    page.setDefaultTimeout(12000);
    const errors=[];
    page.on('response',r=>{if(r.status()>=400) console.log(r.status(),new URL(r.url()).pathname);});
    page.on('pageerror',e=>errors.push(e.message));
    async function preview(name){
      if(!process.env.QA_OUTPUT) return;
      fs.mkdirSync(process.env.QA_OUTPUT,{recursive:true});
      await page.screenshot({path:path.join(process.env.QA_OUTPUT,name+'.png'),animations:'disabled'});
    }
    await page.goto(url);
    await preview('pair');
    const submit=()=>page.click('form button');
    await page.fill('[name=code]',code[0]==='1'?'2'.repeat(12):'1'.repeat(12));
    await submit();
    await page.locator('[role=alert]').waitFor();
    await page.fill('[name=code]',code);
    await submit();
    await page.waitForSelector('#credentials [name=username]');
    assert.ok(await page.evaluate(()=>window.isSecureContext));
    await page.fill('#credentials [name=username]',account.username);
    await page.fill('#credentials [name=password]',account.password);
    await page.click('#submit-auth');
    await page.click('#mobile-create');
    await preview('editor');
    await page.fill('#editor [name=title]','Seaside');
    await page.fill('#editor [name=content]','海边散步 at 4 pm.');
    await page.click('#save');
    const card=page.locator('.collection-card').filter({hasText:'Seaside'});
    await card.waitFor();
    await page.reload();
    await page.click('#language');
    await preview('collection');
    await page.click('#batch-open');
    await page.locator('#batch-dialog input[type=file]').setInputFiles(['书单','展览','旅途'].map(name=>({
      name:name+'.md', mimeType:'text/plain', buffer:Buffer.from('Synthetic note')
    })));
    await page.locator('#batch-list li').last().waitFor();
    await preview('batch');
    await page.keyboard.press('Escape');
    await card.click();
    assert.equal(await page.locator('#reader-body').innerText(),'海边散步 at 4 pm.');
    await page.keyboard.press('Escape');
    const cookies=await ctx.cookies(url);
    for(const name of ['JSESSIONID','__Host-MemoraPhone']){
      const c=cookies.find(c=>c.name===name);
      assert.ok(c?.secure&&c.httpOnly&&c.sameSite==='Strict');
    }
    await page.click('#logout');
    await page.waitForSelector('#submit-auth');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForSelector('#notice');
    assert.equal(await page.evaluate(() => caches.keys().then(keys => keys.length)),0);
    await preview('offline');
    await page.fill('textarea','Draft for later');
    const [download]=await Promise.all([page.waitForEvent('download'),page.click('#save')]);
    assert.equal(fs.readFileSync(await download.path(),'utf8'),'Draft for later');
    await ctx.setOffline(false);
    await page.reload();
    await page.waitForSelector('#submit-auth');
    console.log('PASS offline draft, download and reconnect with no private caches.');
    assert.deepEqual(errors,[]);
    console.log('PASS verified certificate, pairing gate, wrong code, login, save, reload, original text, secure cookies and logout.');
  } finally { await other.http.dispose();await browser.close(); }
}
check().catch(e=>{console.error(e.message);process.exitCode=1;});
