// A deterministic design, no live accounts. Exercise both web decisions and the offline guide.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const question='城市绿地覆盖对夏季地表温度有什么影响？';
const design={question,unit:'每行记录一个网格在一个观测期内的平均值。',
 method:'在同一城市和月份内，比较植被指数不同的网格。',
 variables:[
  {name:'建成区比例',role:'control',measure:'网格内建成面占比（%）',terms:['土地覆盖']},
  {name:'地表温度',role:'y',measure:'取白天地表温度，按产品说明换算为摄氏度。',terms:[]},
  {name:'植被覆盖',role:'x',measure:'按网格计算平均植被指数（NDVI）。',terms:['NDVI']},
  {name:'降水量',role:'控制变量',measure:'统计同一观测期的累计降水量（毫米）。',terms:['降雨量']},
  {name:'现场记录',mode:'collect',measure:'同一时段拍摄样方并记录遮阴情况。',terms:[]}
 ],steps:['下载同一城市、同一月份的植被指数和地表温度影像。','先按质量标记排除云层遮挡，再统一两份影像的网格。','比较不同植被覆盖下的平均地表温度，控制降水量和建成区比例。'],
 limitation:'遥感地表温度和近地面气温衡量的对象不同。',fallback:'云量过大时改用有共同观测的月份。',request:null};
const reviewed={...design,use_data:false,sources:[null,'geo-mod11',null,null,null]};
const root=path.resolve(__dirname,'../../docs/index.html');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_FOR_TESTING,headless:true});
 try{
  const p=await b.newPage({viewport:{width:390,height:844}});
  p.setDefaultTimeout(4600);
  const errors=[],calls=[];
  p.on('pageerror',e=>errors.push(e.message));
  const click=act=>p.locator('[data-act="'+act+'"]:visible').first().click();
  const capture=async name=>{
   if(process.env.LUWEN_SCREENSHOTS)await p.screenshot({path:path.join(process.env.LUWEN_SCREENSHOTS,name+'.png')});
  };
  const fits=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
    [...document.querySelectorAll('dialog[open]')].every(d=>d.scrollWidth<=d.clientWidth)));
  await p.route(/^https?:/,async route=>{
   const body=route.request().postDataJSON(),input=JSON.parse(body.messages.at(-1).content);
   calls.push(input);
   const answer=input.trial?reviewed:design;
   return route.fulfill({json:{choices:[{message:{content:JSON.stringify(answer)}}]}});
  });
  await p.goto(pathToFileURL(root).href);
  const submit=async query=>{await p.fill('#q',query);await p.click('.submit');await p.waitForSelector('#byField')};
  await submit(question);
  assert.equal(calls.length,0);
  await capture('offline-phone');
  assert.match(await p.innerText('#byField'),/NASA MODIS/);
  assert.deepEqual(await p.locator('#byField .roleMark').allTextContents(),['X 解释变量','Y 结果变量']);
  assert.doesNotMatch(await p.innerText('#byField'),/气象|气温/);
  await p.check('#onlyPublic');
  await click('alt');
  assert.equal(await p.locator('#findField').getAttribute('placeholder'),'搜索公开数据库');
  await p.fill('#findField','CRSP');
  assert.equal(await p.locator('#sourceOptions .sourceOption').count(),0);
  await click('dismiss');await click('home');await click('model');
  await p.fill('#providerKey','synthetic-credential');await p.click('#connectModel [type=submit]');
  await submit(question);
  const fields=p.locator('#byField .measureRow');
  assert.equal(calls.length,2);
  assert(calls[0].format.variables[0].role);
  assert.equal(calls[1].candidates[1][0][0],'geo-mod11');
  assert.equal(calls[1].candidates[2][0][0],'geo-mod13');
  assert.match(await fields.nth(0).innerText(),/X 解释变量/);
  assert.match(await fields.nth(1).innerText(),/Y 结果变量/);
  assert.match(await fields.nth(2).innerText(),/控制变量/);
  assert.match(await fields.last().innerText(),/自行采集/);
  assert.equal(await fields.first().locator('a.openField').count(),2);
  assert.equal(await p.locator('.walk[open]').count(),0);
  assert.match(await p.innerText('.walk summary'),/下载同一城市/);
  await capture('fields-phone');
  await p.click('.walk summary');assert(await p.locator('.studyMethod').isVisible());
  await p.click('.walk summary');
  await click('groupFields');await capture('grouped-phone');
  assert(await p.locator('#bySource').isVisible());await click('groupFields');
  await fields.nth(0).locator('.chooseDB').click();await capture('choose-phone');
  await p.fill('#findField','Landsat');
  await p.locator('[data-act=changeStudySource][data-val="2|geo-landsat"]').click();
  assert.match(await fields.first().locator('.openField').first().innerText(),/Landsat/);
  const file=p.waitForEvent('download');await click('studyDownload');
  const md=fs.readFileSync(await (await file).path(),'utf8');
  assert.match(md,/X 解释变量.*已选 \[USGS Landsat/);assert.doesNotMatch(md,/synthetic-credential/);
  await click('studyHandoff');
  const next=p.waitForEvent('download');await click('studyJSON');
  const json=JSON.parse(fs.readFileSync(await (await next).path(),'utf8'));
  assert.equal(json.plan.variables[2].source,'geo-landsat');
  assert.deepEqual(Object.keys(json).sort(),['format','plan','public_only','snapshot']);
  for(const field of json.plan.variables)assert(Object.keys(field).every(k=>['name','measure','terms','source','mode','databases','role'].includes(k)));
  assert.equal(json.plan.variables[4].mode,'collect');
  assert.equal(json.plan.variables[2].role,'x');
  if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(json),{flag:'wx'});
  await fields.first().locator('.chooseDB').click();
  await p.locator('[data-act=changeStudySource][data-val="2|"]').click();
  assert.match(await fields.first().innerText(),/自行采集/);
  assert.equal(await fields.first().locator('a.openField').count(),0);
  await fields.first().locator('.chooseDB').click();
  await p.locator('[data-act=changeStudySource][data-val="2|geo-mod13"]').click();
  for(const width of [320,360,390,430,768,1024,1366]){
   await p.setViewportSize({width,height:width<640?800:910});
   await fits();await click('groupFields');await fits();await click('groupFields');
   await fields.first().locator('.chooseDB').click();await fits();await click('dismiss');
  }
  await click('home');await submit(question);
  assert.equal(await p.locator('.walk[open]').count(),1);
  await capture('fields-desktop');await click('groupFields');await capture('grouped-desktop');
  assert.equal(calls.length,4);assert.deepEqual(errors,[]);
  console.log('Plan OK: roles, per-field sources, disclosure, offline filtering, both views, reassigning, exports, 320–1366 px.');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
