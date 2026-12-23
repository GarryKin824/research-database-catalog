// Simulate a trusted HTTPS origin and restart an actual MV3 browser profile.
// No external requests or personal browser profiles are used.
const {chromium}=require('playwright-core');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const site=path.resolve(process.argv[2]),extension=path.resolve(process.argv[3]),root=path.resolve(process.argv[4]||'.');
const key='temporary-browser-test-value',target='https://luwen.test/',campus='https://token.xmu.edu.cn/v1/chat/completions';
async function run(useExtension){
 const dir=fs.mkdtempSync(path.join(root,'luwen-session-'));
 let ctx,base,requests=0;
 const errors=[];
 async function browser(){
  ctx=await chromium.launchPersistentContext(dir,{executablePath:process.env.CHROME_FOR_TESTING,headless:true,channel:'chromium',
   args:useExtension?['--load-extension='+extension,'--disable-extensions-except='+extension]:[]});
  base=target;
  if(useExtension){
   const ext=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:9000});
   base='chrome-extension://'+new URL(ext.url()).host+'/index.html';
  }
  ctx.setDefaultTimeout(5000);
  await ctx.route(/^https?:\/\//,async r=>{
   const req=r.request(),url=req.url();
   if(url===campus){
    assert.equal(req.headers().authorization,'Bearer '+key);
    assert.equal(req.postDataJSON().model,'local');
    requests++;return r.fulfill({json:{choices:[{message:{content:'OK'}}]}});
   }
   if(url===target||url==='https://elsewhere.test/')return r.fulfill({path:path.join(site,'index.html'),contentType:'text/html; charset=utf-8'});
   if(url===target+'favicon.ico')return r.fulfill({status:204});
   errors.push('unexpected request');return r.abort();
  });
 }
 const visit=async(url=base)=>{
  const p=await ctx.newPage();
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url);await p.waitForSelector('#q');
  return p;
 };
 const connected=async p=>p.waitForSelector('.modelBadge.connected');
 const open=async p=>p.click('[data-act=model]');
 const confirm=async p=>{await p.click('#connectModel [type=submit]');await connected(p)};
 const status=async p=>p.evaluate(()=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('luwen.model.v1');
  open.onerror=reject;
  open.onsuccess=()=>{
   const db=open.result,read=db.transaction('connection').objectStore('connection').get('active');
   read.onsuccess=()=>{
    const r=read.result;db.close();
    resolve(r?{fields:Object.keys(r).sort(),exportable:r.key.extractable,plain:new TextDecoder().decode(r.data),nonce:r.iv.length}:null);
   };
  };
 }));
 try{
  await browser();
  const p=await visit();
  await open(p);assert.equal(await p.isChecked('#rememberModel'),false);
  await p.selectOption('#campusMode','local');await p.fill('#providerKey',key);
  await p.check('#rememberModel');await confirm(p);
  const stored=await status(p);
  assert.deepEqual(stored.fields,['data','iv','key']);assert.equal(stored.nonce,12);assert(!stored.exportable);
  assert(!stored.plain.includes(key));
  assert(!await p.evaluate(k=>JSON.stringify([localStorage,sessionStorage]).includes(k),key));
  await p.reload();await connected(p);assert.equal(requests,0);
  await ctx.close();await browser();
  const a=await visit();await connected(a);
  assert.match(await a.innerText('.modelBadge'),/校内/);
  const b=await visit();await connected(b);
  assert.equal(requests,0);
  if(!useExtension){
   const other=await visit('https://elsewhere.test/');await open(other);
   assert(!await other.isChecked('#rememberModel'));assert.equal(await status(other),null);
  }
  await open(a);
  assert.equal(await a.locator('[data-act="pickModel"]').count(),2);
  await a.click('[data-act=manageModels]');await a.locator('[data-act="editAccount"]').last().click();
  assert(await a.isChecked('#rememberModel'));assert.equal(await a.inputValue('#providerKey'),'');
  await a.click('[data-act=testModel]');await a.waitForSelector('#connectionStatus.ok');
  assert.equal(requests,1);
  await a.click('[data-act=dismiss]');await open(a);await a.click('[data-act=addModel]');
  await a.selectOption('#provider','deepseek');
  assert(!await a.isChecked('#rememberModel'));
  await a.click('[data-act=testModel]');await a.waitForSelector('#connectionStatus.warn');assert.equal(requests,1);
  await a.click('[data-act=dismiss]');await open(a);await a.click('[data-act=manageModels]');
  await a.locator('[data-act="editAccount"]').last().click();
  await a.click('[data-act=disconnect]');await a.click('[data-act=disconnect]');
  await b.waitForSelector('.modelBadge.connected',{state:'detached'});
  assert.equal(await status(b),null);
  await b.reload();await b.waitForSelector('#q');await open(b);
  assert(!await b.isChecked('#rememberModel'));
  await b.fill('#providerKey',key);await confirm(b);
  await b.reload();await b.waitForSelector('#q');
  assert.equal(await b.locator('.modelBadge.connected').count(),0);
  assert.equal(await status(b),null);
  assert.equal(requests,1);assert.deepEqual(errors,[]);
  console.log(useExtension?'Extension':'HTTPS','OK: encrypted opt-in, reload / browser restart, no silent calls, provider isolation, forget across tabs, memory-only default');
 }finally{
  if(ctx)await ctx.close();
  if(path.dirname(dir)===root&&path.basename(dir).startsWith('luwen-session-'))fs.rmSync(dir,{recursive:true,force:true,maxRetries:4});
 }
}
(async()=>{await run(false);await run(true)})().catch(e=>{console.error(e);process.exitCode=1});
