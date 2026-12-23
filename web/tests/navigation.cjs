// Browser-only scope: the library directory must never narrow the research index.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const file=path.resolve(__dirname,'../../docs/index.html');
const data=JSON.parse(fs.readFileSync(file,'utf8').match(/id="bundle">([^<]+)<\/script>/)[1]);
const campus=data.sources.filter(s=>s.kind==='馆藏').map(s=>s.id).sort();
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_FOR_TESTING,headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e.message));
  const click=act=>page.locator('[data-act="'+act+'"]:visible').first().click();
  const listed=()=>page.locator('#dbResults .srcname button').evaluateAll(rows=>rows.map(el=>el.dataset.val));
  const query=q=>page.fill('#searchDB',q);
  const fits=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.goto(pathToFileURL(file).href);
  await click('finder');
  assert.equal(await page.innerText('.catalog h1'),'数据库导航');
  assert.match(await page.innerText('.dbcount'),/厦大馆藏/);
  for(let i=0;i<20&&await page.locator('[data-act=loadMore]').count();i++)await click('loadMore');
  assert.deepEqual((await listed()).sort(),campus);
  await page.selectOption('#subjectDB','经济金融');
  assert((await listed()).every(id=>campus.includes(id)));
  await click('resetDB');
  for(const [term,id] of [['知网','13543612'],['CFPS','rd-cfps'],['MoMA','archive-art'],['FOMC','fed-calendar'],['WDI','ext-world-bank-wdi']]){
   await query(term);assert((await listed()).includes(id),term);
  }
  await page.locator('#dbResults [data-act=star][data-val="ext-world-bank-wdi"]').click();
  await page.selectOption('#filterDB','campus');assert(!(await listed()).includes('ext-world-bank-wdi'));
  await page.selectOption('#filterDB','public');assert((await listed()).includes('ext-world-bank-wdi'));
  await page.selectOption('#filterDB','');await query('');
  assert.match(await page.innerText('.dbcount'),/厦大馆藏/);
  assert((await listed()).every(id=>campus.includes(id)));
  for(const width of [320,375,390,768,1280]){
   await page.setViewportSize({width,height:820});await fits();
  }
  await click('saved');assert.deepEqual(await listed(),['ext-world-bank-wdi']);
  await click('finder');await page.selectOption('#toolDB','any');await query('WDI');
  assert((await listed()).includes('ext-world-bank-wdi'));
  await click('dataMenu');await click('batch');await page.waitForSelector('.batchPage');
  await click('dismiss');await click('home');
  await page.fill('#q','城市绿地覆盖对夏季地表温度有什么影响？');await page.click('.submit');
  assert.match(await page.innerText('#byField'),/NASA MODIS/);
  await click('finder');await click('resume');await click('alt');await page.fill('#findField','Landsat');
  assert.match(await page.innerText('#sourceOptions'),/USGS Landsat/);
  assert.deepEqual(errors,[]);
  console.log(campus.length+' campus entries only. External search, filters, saved items, batch, field lookup and resume OK.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
