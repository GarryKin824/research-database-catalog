// Two independent browser contexts with a real local WebRTC channel.
// Except for an explicit --live-signaling run, no external service is used.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const {design,reviewed}=require('./responses.cjs');
const live=process.argv.includes('--live-signaling');
const realHost=process.argv.includes('--host');
const pc='http://127.0.0.1:19217',site='https://luwen.unitedape.chatgpt.site';
const fake='test-host-local-only-credential';
const q=design.question;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_FOR_TESTING,headless:true});
 const box=new Map(),logs=[],errors=[],sent=[];
 try{
  const desktop=await browser.newPage({viewport:{width:1160,height:870}});
  const phone=await browser.newPage({viewport:{width:375,height:810},isMobile:true,hasTouch:true});
  for (const page of [desktop,phone]){
   page.setDefaultTimeout(live?35000:14500);
   page.on('pageerror',e=>errors.push(e.message.slice(0,100)));
   await page.route(/^https?:/,async route=>{
    const req=route.request(),url=req.url(),headers=req.headers(),body=req.postData()||'';
    if(url===site+'/api/phone'){
     assert(!headers.authorization&&!body.includes(fake)&&!body.includes('candidate:')&&!body.includes(q));
     logs.push(body);
     if(live)return route.continue();
     const obj=JSON.parse(body),reply={headers:{'access-control-allow-origin':headers.origin||site}};
     if(obj.box){assert(!box.has(obj.id));box.set(obj.id,obj.box);return route.fulfill({...reply,status:201})}
     const msg=box.get(obj.id);box.delete(obj.id);
     return route.fulfill({...reply,status:msg?200:204,body:msg||''})
    }
    if(url===pc+'/api/xmu/chat'){
     assert(page===desktop);assert.equal(headers.authorization,'Bearer '+fake);
     const data=JSON.parse(JSON.parse(body).messages[1].content);
     sent.push(data);
     return route.fulfill({json:{choices:[{message:{content:JSON.stringify(data.trial?reviewed:design)}}]}});
    }
    if(page===desktop&&url===pc+'/'){
     if(realHost)return route.continue();
     const html=zlib.gunzipSync(fs.readFileSync(path.resolve(__dirname,'../../campus/page.gz'))).toString()
      .replace('</head>','<meta name="luwen-xmu" content="personal"><meta name="luwen-session" content="'+'a'.repeat(43)+'"></head>');
     return route.fulfill({body:html,contentType:'text/html;charset=utf-8'});
    }
    if(page===phone&&url.startsWith(site+'/')){
     assert(!headers.authorization);
     if(live)return route.continue();
     return route.fulfill({path:path.resolve(__dirname,'../../docs/index.html'),contentType:'text/html;charset=utf-8'});
    }
    throw Error('Unexpected outbound request')
   });
  }
  await desktop.addInitScript(()=>{document.addEventListener('DOMContentLoaded',()=>{const make=window.qrcode;window.qrcode=(...args)=>{const qr=make(...args);const add=qr.addData;qr.addData=function(data){window.qrReadByTest=data;return add.call(qr,data)};return qr}})});
  await desktop.goto(pc);await desktop.click('[data-act=model]');await desktop.fill('#providerKey',fake);
  await desktop.click('#connectModel [type=submit]');
  await desktop.click('.modelBadge.connected');await desktop.click('[data-act=phonePair]');
  await desktop.waitForSelector('#linkCode svg, #linkStatus');
  await desktop.waitForFunction(()=>document.querySelector('#linkCode svg')||document.querySelector('#linkStatus')?.innerText.includes('未完成'));
  if(!await desktop.isVisible('#linkCode svg'))throw Error('No QR '+await desktop.innerText('#linkStatus'));
  const qr=await desktop.evaluate(()=>window.qrReadByTest);
  assert(qr&&qr.startsWith(locationForTest())&&!qr.includes(fake));
  await phone.goto(qr);await phone.click('#acceptPC');
  assert(!phone.url().includes('#'));
  await desktop.waitForSelector('#allowPhone');assert.equal(await desktop.innerText('#linkCode'),await phone.innerText('#linkCode'));
  assert.equal(sent.length,0);
  await desktop.click('#allowPhone');await phone.waitForSelector('.modelBadge.connected');
  assert(!await phone.evaluate(k=>document.body.innerText.includes(k),fake));
  await phone.fill('#q',q);await phone.click('.submit');
  await phone.waitForSelector('.studyPlan');assert.equal(sent.length,2);assert.equal(sent[0].input,q);
  assert(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await phone.click('.modelBadge.connected');await phone.click('#disconnectPeer');
  await desktop.waitForFunction(()=>!phoneLink.paired());
  assert(!await phone.isVisible('.modelBadge.connected'));
  assert.equal(errors.length,0,JSON.stringify(errors));
  assert(logs.length>=4);assert(!logs.join('').includes(qr.split('=')[1]));
  console.log('Paired browser test passed. Signaling:',live?'live':'test','Desktop:',realHost?'local server':'test','model calls:',sent.length);
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message.slice(0,220));process.exitCode=1});
function locationForTest(){return site+'/#phone='}
