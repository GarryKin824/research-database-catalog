// Run with a freshly built unpacked extension and Chrome for Testing / Chromium.
const {chromium}=require('playwright-core'),path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const target=path.resolve(process.argv[2]);
 const profile=fs.mkdtempSync(path.resolve(process.argv[3]||'.','qa-profile-'));
 const ctx=await chromium.launchPersistentContext(profile,{executablePath:process.env.CHROME_FOR_TESTING,headless:true,channel:'chromium',args:['--load-extension='+target,'--disable-extensions-except='+target]});
 const issues=[];ctx.on('page',page=>{page.on('pageerror',e=>issues.push(e.message));page.on('console',msg=>{if(msg.type()==='error')issues.push(msg.text().slice(0,100))})});
 try{
  const ext=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:9000});
  const host=new URL(ext.url()).host;
  assert(host&&ext.url().endsWith('/background.js'));
  const manifest=await ext.evaluate(()=>chrome.runtime.getManifest());
  assert.deepEqual(manifest.host_permissions,['https://token.xmu.edu.cn/*']);
  assert(!manifest.content_scripts && !manifest.externally_connectable);
  assert.deepEqual(manifest.permissions,['contextMenus','storage']);
  const welcome=ctx.pages().find(p=>p.url().startsWith('chrome-extension://'+host+'/index.html'))||
    await ctx.waitForEvent('page',{predicate:p=>p.url().startsWith('chrome-extension://'+host+'/index.html'),timeout:6000});
  await welcome.locator('#connectModel').waitFor({timeout:5000});
  assert.equal(await welcome.innerText('#modalTitle'),'鹭问扩展已安装');
  assert.equal(await welcome.inputValue('#providerKey'),'');
  assert.equal(await welcome.locator('.guideTrigger').count(),0);
  await welcome.reload();
  await welcome.locator('#q').waitFor();
  assert.equal(await welcome.locator('#connectModel').count(),0);
  const win=ctx.waitForEvent('page',{timeout:6000});await ext.evaluate(()=>launch());
  const app=await win;
  await app.locator('#q').waitFor({timeout:6000});
  assert.equal(app.url(),'chrome-extension://'+host+'/index.html');
  for(const q of ['中国和日本的预期寿命差距缩小了吗？','知网','只供本地测试 <img src=x onerror=alert(1)>']){
   const next=ctx.waitForEvent('page',{timeout:6000});
   await ext.evaluate(q=>openSelection(q),q);
   const page=await next;
   await page.locator('.question h1').waitFor({timeout:6000});
   assert.equal(await page.locator('.question h1').innerText(),q);
   assert(!page.url().includes('#')&&!page.url().includes(encodeURIComponent(q)));
   assert.equal(await page.locator('img').count(),0);
   assert.equal(await ext.evaluate(async()=>Object.keys(await chrome.storage.session.get(null)).length),0);
   if(q.startsWith('中国'))assert.equal(await page.locator('#plot svg').count(),1);
   if(q==='知网'){
    await page.locator('[data-act="tools"]').first().click();
    assert.match(await page.locator('#modal').innerText(),/MCP/);
   }
   const items=await page.evaluate(()=>Object.values(localStorage));
   assert(!items.join(' ').includes(q));
  }
  assert.deepEqual(issues,[]);
  console.log('Extension OK: real MV3 worker, launch, selected question, chart, tools, no retained payload or HTML injection');
 }finally{await ctx.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
