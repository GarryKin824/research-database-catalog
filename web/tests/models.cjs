// Synthetic keys and intercepted requests only. No real provider or browser profile.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),path=require('node:path');
const site='https://luwen.test/',campus='https://token.xmu.edu.cn/v1/chat/completions';
const campusKey='sample-school-only',secondKey='sample-api-only',otherKey='sample-gateway-only';
const secrets=[campusKey,secondKey,otherKey],err=[],sent=[];
const html=path.resolve(__dirname,'../../docs/index.html');
async function seedV1(page){
 // Exercise migration with the previous single-connection record and unchanged origin binding.
 await page.evaluate(async config=>{
  const dbName='luwen.model.v1',codec=new TextEncoder(),iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:codec.encode(dbName+'|'+location.origin)},key,codec.encode(JSON.stringify(config)));
  await new Promise((resolve,reject)=>{
   const op=indexedDB.open(dbName,1);
   op.onerror=reject;
   op.onupgradeneeded=()=>op.result.createObjectStore('connection');
   op.onsuccess=()=>{const tx=op.result.transaction('connection','readwrite');
    tx.objectStore('connection').put({key,iv,data},'active');
    tx.oncomplete=()=>{op.result.close();resolve()};tx.onabort=reject;
   };
  });
 },{id:'xmu',model:'deepseek-v4.1-flash',url:campus,key:campusKey});
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_FOR_TESTING,headless:true});
 try{
  const context=await browser.newContext(),p=await context.newPage();
  p.setDefaultTimeout(4000);
  p.on('pageerror',e=>err.push(e.message));
  p.on('console',e=>{if(secrets.some(k=>e.text().includes(k)))err.push('unexpected credential')});
  let failure=false;
  await context.route(/^https?:/,async r=>{
   const req=r.request(),url=req.url(),u=new URL(url),headers=req.headers();
   if(url===site)return r.fulfill({path:html,contentType:'text/html; charset=utf-8'});
   if(url===site+'favicon.ico')return r.fulfill({status:204});
   if(!['GET','POST'].includes(req.method())){err.push(req.method());return r.abort()}
   const key=({[new URL(campus).host]:campusKey,'api.openai.com':secondKey,'agent.example.org':otherKey})[u.host];
   if(!key||headers.authorization!=='Bearer '+key||headers.cookie||headers.referer)err.push('credential isolation');
   if(secrets.some(k=>(url+(req.postData()||'')).includes(k)))err.push('untrusted payload');
   if(req.method()==='GET'){
    sent.push({url});
    if(failure)return r.fulfill({status:403,json:{error:{message:campusKey}}});
    const data=['gpt-6.3-astra','gpt-5.4','gpt-4o','gpt-4o','text-embedding-3-small',null,secondKey,'<invalid>'];
    return r.fulfill({json:{data:data.map(id=>({id}))}});
   }
   const body=req.postDataJSON();sent.push({url,body});
   return r.fulfill({json:{choices:[{message:{content:'OK'}}]}});
  });
  const click=a=>p.locator('[data-act="'+a+'"]:visible').last().click();
  const menu=async()=>{await click('model');await p.waitForSelector('#modelPicker')};
  const row=label=>p.locator('.modelRow').filter({hasText:label});
  const choose=async name=>{await menu();await row(name).click();await p.waitForSelector('#modelPicker',{state:'detached'})};
  const check=async level=>{
   await click('tuneModel');await p.waitForSelector('#effortRange');
   const target=p.locator('[data-act=setEffort][data-val="'+level+'"]');
   await target.click();await p.waitForSelector('.effortTrigger[aria-expanded=true]');
   assert.equal(await target.getAttribute('aria-pressed'),'true');
   await p.keyboard.press('Escape');
  };
  const save=async()=>{await p.locator('#connectModel [type=submit]').click();await p.waitForSelector('#modal',{state:'hidden'})};
  const edit=async model=>{
   await menu();await click('manageModels');
   await p.locator('[data-act=editAccount]').filter({hasText:model}).click();
  };
  const test=async match=>{
   const n=sent.length;
   await click('testModel');await p.waitForSelector('#connectionStatus.ok');
   assert.equal(sent.length,n+1);
   const body=sent.at(-1).body;
   for(const [key,value] of Object.entries(match))assert.deepEqual(body[key],value,key);
   await click('dismiss');
  };
  await p.goto(site);await seedV1(p);await p.reload();await p.waitForSelector('.modelBadge.connected');
  assert.match(await p.innerText('.modelBadge'),/DeepSeek/);
  await menu();assert.equal(await p.locator('.modelRow').count(),2);await p.keyboard.press('Escape');
  await click('tuneModel');await p.waitForSelector('#effortRange');
  await p.press('#effortRange','End');await p.waitForSelector('.effortTrigger:has-text("最高")');
  await p.press('#effortRange','ArrowLeft');await p.waitForSelector('.effortTrigger:has-text("深度")');
  await p.keyboard.press('Escape');await choose('GLM');await check('low');
  assert.equal(sent.length,0);
  await edit('GLM');
  assert.equal(await p.inputValue('#providerKey'),'');
  await test({model:'local',reasoning_effort:'low',thinking:{type:'enabled'}});
  await choose('DeepSeek');assert.match(await p.innerText('.effortTrigger'),/深度/);
  await edit('DeepSeek');
  await test({model:'deepseek-v4.1-flash',reasoning_effort:'high',thinking:{type:'enabled'}});
  await menu();await click('addModel');await p.selectOption('#provider','openai');
  await click('readModels');await p.waitForSelector('#connectionStatus.warn');assert.equal(sent.length,2);
  await p.fill('#providerKey',secondKey);await click('readModels');await p.waitForSelector('#connectionStatus.ok');
  assert.equal(sent.at(-1).url,'https://api.openai.com/v1/models');
  assert.equal(await p.locator('#campusMode option').count(),4);
  await p.selectOption('#modelLevel','xhigh');
  await p.locator('#additionalModels summary').click();
  await p.locator('#extraChoices input[value="gpt-5.4"]').check();
  await p.locator('#extraChoices input[value="gpt-4o"]').check();
  await p.check('#rememberModel');await save();
  await p.reload();await p.waitForSelector('.modelBadge.connected');
  assert.match(await p.innerText('.modelBadge'),/GPT-6.3 Astra/);
  assert.match(await p.innerText('.effortTrigger'),/超深/);
  await menu();assert.equal(await p.locator('.modelRow').count(),5);
  assert.equal(await p.locator('.modelRow[aria-pressed=true]').count(),1);
  await p.keyboard.press('Escape');await edit('GPT-6.3');
  await test({model:'gpt-6.3-astra',reasoning_effort:'xhigh',store:false,thinking:undefined});
  await choose('gpt-4o');assert.equal(await p.locator('.effortTrigger').count(),0);
  await choose('GPT-5.4');await check('off');
  await edit('GPT-5.4');await test({model:'gpt-5.4',reasoning_effort:'none'});
  await choose('DeepSeek');await check('off');await edit('DeepSeek');
  await test({model:'deepseek-v4.1-flash',reasoning_effort:undefined,thinking:{type:'disabled'}});
  await click('tuneModel');await click('resetEffort');await p.waitForSelector('.effortTrigger:has-text("默认")');await p.keyboard.press('Escape');
  await edit('DeepSeek');await test({model:'deepseek-v4.1-flash',reasoning_effort:undefined,thinking:undefined});
  const before=sent.length;
  await p.fill('#q','do not transmit '+secondKey);await p.click('.submit');
  assert.match(await p.innerText('#inlineErr'),/密钥/);assert.equal(sent.length,before);await p.fill('#q','');
  await menu();await click('addModel');await p.selectOption('#provider','custom');
  await p.fill('#endpoint','https://agent.example.org/v1');await p.fill('#modelId','custom-chat');
  await click('testModel');await p.waitForSelector('#connectionStatus.warn');assert.equal(sent.length,before);
  await p.fill('#providerKey',otherKey);failure=true;
  await click('readModels');await p.waitForSelector('#connectionStatus.warn');
  assert.equal(sent.at(-1).url,'https://agent.example.org/v1/models');
  assert.equal(await p.inputValue('#modelId'),'custom-chat');await save();
  await edit('custom-chat');await test({model:'custom-chat',reasoning_effort:undefined});
  await choose('GLM');
  const total=sent.length;await p.reload();await p.waitForSelector('.modelBadge.connected');await menu();
  assert.equal(await row('custom-chat').count(),0);
  assert.equal(await p.locator('.modelRow').count(),5);
  assert.equal(sent.length,total);
  await click('manageModels');
  const first=p.locator('.manageRow').filter({hasText:'GPT-5.4'}).locator('[data-act=removeModel]');
  await first.click();await first.click();await p.waitForSelector('.manageRow:has-text("GPT-5.4")',{state:'detached'});
  await click('dismiss');await p.reload();await p.waitForSelector('.modelBadge.connected');
  await menu();assert.equal(await row('GPT-5.4').count(),0);assert.equal(await row('GPT-6.3').count(),1);
  await p.keyboard.press('Escape');
  await p.fill('#q','preserve this draft');
  for(const width of [320,390,768,1280]){
   await p.setViewportSize({width,height:width===320?540:780});
   for(const opener of ['model','tuneModel']){
    await click(opener);const rect=await p.locator('#modelPicker').boundingBox();
    assert(rect.x>=0&&rect.y>=0&&rect.x+rect.width<=width&&rect.y+rect.height<=p.viewportSize().height);
    await p.keyboard.press('Escape');
   }
   assert.equal(await p.inputValue('#q'),'preserve this draft');
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  for(const s of secrets)assert(!await p.evaluate(k=>[document.body.innerText,JSON.stringify(localStorage),JSON.stringify(sessionStorage)].join('').includes(k),s));
  assert.equal(sent.length,total);assert.deepEqual(err,[]);
  console.log('Models OK: legacy record, per-key consent, discovery and multi-add, effort mapping, credential isolation, forget, reload, 4 widths');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
