// Test the actual one-line prompt and manual fallback without changing the system clipboard.
const {chromium}=require('playwright-core');
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const read=name=>fs.readFileSync(path.join(root,name),'utf-8');
const prompt=read('README.md').split('\n').find(line=>line.includes('/main/INSTALL.md'));
assert(prompt&&read('scripts/PLUGIN.md').includes(prompt));
const url=prompt.match(/https:\/\/\S+\/main\/INSTALL\.md/)[0];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_FOR_TESTING,headless:true});
 try{
  const p=await browser.newPage();
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(4500);
  await p.addInitScript(()=>{
   Object.defineProperty(navigator,'clipboard',{value:{async writeText(text){
    if(window.deny)throw new Error('denied');
    window.copied=text;
   }}});
  });
  const click=name=>p.locator('[data-act="'+name+'"]:visible').last().click();
  const file=pathToFileURL(path.join(root,'docs/index.html')).href;
  for(const [width,height] of [[1360,840],[375,812],[320,568]]){
   await p.setViewportSize({width,height});
   await p.goto(file);
   await click('getAgent');
   assert.equal(await p.innerText('#installPrompt'),prompt);
   assert.equal(await p.getAttribute('.installActions a','href'),url);
   assert.equal(await p.locator('#manualSetup').evaluate(el=>el.open),false);
   assert(!await p.isVisible('#afterDownload'));
   assert(await p.locator('.installPanel').evaluate(el=>el.scrollWidth<=el.clientWidth));
   await click('copyInstall');
   await p.waitForFunction(()=>window.copied);
   assert.equal(await p.evaluate(()=>window.copied),prompt);
   assert.equal(await p.innerText('[data-act="copyInstall"]'),'已复制');
   await p.click('#manualSetup > summary');
   for(const [i,zip] of ['extension','agent','agent','skill'].entries()){
    await p.click('[data-act="selectClient"][data-val="'+i+'"]');
    assert(await p.locator('#manualSetup').evaluate(el=>el.open));
    const a=p.locator('.installPanel a[data-package]');
    assert(await a.isVisible());
    assert((await a.getAttribute('href')).endsWith('/docs/luwen-'+zip+'.zip'));
    assert(await p.locator('.installPanel').evaluate(el=>el.scrollWidth<=el.clientWidth));
   }
   await p.evaluate(()=>{window.deny=true});
   await click('copyInstall');
   const selected=await p.locator('#copyFallback').evaluate(el=>
    el.readOnly&&el.value.substring(el.selectionStart,el.selectionEnd));
   assert.equal(selected,prompt);
  }
  assert.deepEqual(errors,[]);
  console.log('Install OK: prompt matches README and plugin, clipboard fallback, manual routes, 3 widths');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
