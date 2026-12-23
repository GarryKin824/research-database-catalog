// Pass a deployed URL or the build_release.py directory with its ZIP to verify downloads.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const base=process.argv[2],live=/^https:/.test(base);

const expected=fs.readFileSync(path.resolve(__dirname,'../../docs/luwen-extension.zip'));
(async()=>{
 const server=live?null:require('node:http').createServer((req,res)=>{
  const name=req.url.slice(1)||'index.html';
  if(!['index.html','series.bin','luwen-extension.zip'].includes(name))return res.writeHead(404).end();
  res.setHeader('Content-Type',name==='index.html'?'text/html; charset=utf-8':'application/octet-stream');
  res.end(fs.readFileSync(path.resolve(base,name)));
 });
 if(server)await new Promise(done=>server.listen(0,'127.0.0.1',done));
 const url=live?base:'http://127.0.0.1:'+server.address().port+'/';
 const browser=await chromium.launch({executablePath:process.env.CHROME_FOR_TESTING,headless:true});
 try{
  for(const [width,edge] of [[1280,false],[390,true],[320,false]]){
   const p=await browser.newPage({viewport:{width,height:780},userAgent:'Mozilla/5.0 Chrome/144.0'+(edge?' Edg/144.0':'')});
   const errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   p.setDefaultTimeout(9000);
   await p.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{
    async writeText(text){if(window.deny)throw Error();window.copied=text}
   }}));
   await p.goto(url);
   const q='测试问题 <em>示例</em>';
   await p.fill('#q',q);
   await p.click('[data-act=model]');
   await p.fill('#providerKey','test-only-value');
   const guide=p.locator('#extensionGuide');
   if(width===1280){
    const dl=p.waitForEvent('download',{timeout:30000});
    await p.click('#campusHelp [data-package=extension]');
    const item=await dl;
    assert.equal(item.suggestedFilename(),'luwen-extension.zip');
    assert(expected.equals(fs.readFileSync(await item.path())));
   }else await p.click('#campusHelp .guideTrigger');
   await guide.waitFor();
   assert.equal(await guide.locator('code').innerText(),(edge?'edge':'chrome')+'://extensions/');
   assert(await guide.evaluate(d=>[d,d.querySelector('.guideBody')].every(e=>e.scrollWidth<=e.clientWidth)));
   if(process.env.GUIDE_SCREEN&&width===1280)await guide.screenshot({path:process.env.GUIDE_SCREEN});
   await guide.locator('.browserChoice button').nth(edge?0:1).click();
   await guide.locator('.guideAddress button').click();
   assert.equal(await p.evaluate(()=>window.copied),(edge?'chrome':'edge')+'://extensions/');
   await guide.locator('.copyQuestion').click();
   assert.equal(await p.evaluate(()=>window.copied),q);
   await p.evaluate(()=>window.deny=true);
   await guide.locator('.guideAddress button').click();
   assert.equal(await guide.locator('textarea').inputValue(),(edge?'chrome':'edge')+'://extensions/');
   await p.keyboard.press('Escape');
   await guide.waitFor({state:'detached'});
   assert.equal(await p.inputValue('#providerKey'),'test-only-value');
   await p.click('[data-act=dismiss]');
   await p.click('[data-act=getAgent]');
   await p.click('#manualSetup > summary');
   await p.click('#manualSetup .guideTrigger');
   await guide.locator('.square').click();
   assert(await p.isVisible('#manualSetup .guideTrigger'));
   assert.deepEqual(errors,[]);
   await p.close();
  }
  console.log('Guide OK: ZIP bytes, Chrome and Edge UA, address, question, fallback, stacked forms and 3 widths');
 }finally{server?.close();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
