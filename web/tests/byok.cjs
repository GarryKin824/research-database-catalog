// Tests never use a real credential. Every external request is intercepted.
const {chromium}=require('playwright-core'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
const design={question:'厦门岛内和岛外的常住人口增速有何差异？',unit:'厦门六区按岛内外加总，每行对应一个年份。',method:'用同一年鉴的六区常住人口，比较岛内和岛外从 2010 到 2025 年的累计增幅。',variables:[{name:'常住人口',measure:'按行政区记录年末常住人口，单位为万人。',terms:['厦门统计年鉴','常住人口']},{name:'岛内外分组',measure:'思明和湖里归为岛内，其他四区归为岛外。',terms:['厦门人口']}],steps:['核对六区口径是否发生变动。','分组求和，比较累计增幅。'],limitation:'常住人口不等于户籍人口。',fallback:'缺测时改用各区共同有记录的年份。',request:{dataset:'xiamen',measure:'island_pop',start:2010,end:2025}};
const reviewed={use_data:true,sources:['xm-book','xm-book'],method:'把六区按岛内外分成两组，分别比较常住人口累计增幅和净增人数。',steps:['从年鉴表 1-4-1 提取各区逐年常住人口，核对全市合计。','将思明、湖里加总为岛内，其余四区加总为岛外。','以 2010 年为基期计算两组累计增幅，再比较净增人数。'],limitation:'区级数字经四舍五入，合计可能有尾差。人口增量不能直接解释成迁入人数。',fallback:'若分区统计口径发生变化，缩小到同一口径的共同年份。'};

const key='synthetic-test-value';
const testQuestion='2010 到 2025 年，厦门岛内和岛外哪里的常住人口增长更快？';
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_FOR_TESTING,headless:true});
 try{
  const p=await b.newPage({viewport:{width:1280,height:840}});
  p.setDefaultTimeout(4500);
  const errors=[],requests=[],logs=[];
  let simulate='',block;
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>logs.push(m.text()));
  const click=name=>p.locator('[data-act="'+name+'"]:visible').last().click();
  const submit=async q=>{await p.fill('#q',q);await p.click('.submit')};
  const wait=selector=>p.waitForSelector(selector,{state:'visible'});
  const open=async()=>{await click('model');await wait('#connectModel')};
  const connect=()=>p.click('#connectModel [type=submit]');
  const study=async()=>{await wait('.studyPlan');assert.equal(await p.locator('.studyPlan .warn').count(),0)};
  const getFile=async button=>{
   const f=p.waitForEvent('download');await click(button);
   const data=fs.readFileSync(await (await f).path(),'utf-8');
   assert(!data.includes(key));
   return data;
  };
  await p.route(/^https?:\/\//,async route=>{
   const req=route.request(),headers=req.headers(),url=req.url(),body=req.postDataJSON();
   const content=body.messages.at(-1).content;
   const input=content==='OK'?{}:JSON.parse(content);
   requests.push({headers,url,body,input});
   if(simulate==='delay')await new Promise(resolve=>block=resolve);
   if(simulate==='401'||simulate==='429'||(simulate==='partial'&&input.trial)){
    return route.fulfill({status:simulate==='401'?401:429,json:{error:{message:key}}});
   }
   if(simulate==='network')return route.abort('failed');
   let response=input.trial?{...reviewed}:{...design};
   if(!input.trial&&simulate==='invalid')response.request={dataset:'xiamen',measure:'unknown',unknown:true};
   if(!input.trial&&simulate==='limited')response={...response,question:'本校大学生通勤时间与成绩有关吗？',unit:'大学生',request:{dataset:'student',course:'mat',feature:'traveltime'}};
   if(simulate==='rogue'&&input.trial)response={...reviewed,method:'<img src=x onerror=alert(1)>',sources:['fabricated','https://invalid.example/']};
   if(simulate==='new'&&input.trial)response.method='只比较共同覆盖的年份，替换原来的分析方法。';
   const text=simulate==='broken'?'{garbage':simulate==='echo'?key:content==='OK'?'OK':JSON.stringify(response);
   const reply=headers['x-api-key']?{content:[{type:'text',text}]}:{choices:[{message:{content:text}}]};
   return route.fulfill({json:reply});
  });
  await p.goto(pathToFileURL(path.resolve(__dirname,'../../docs/index.html')).href);
  await submit(testQuestion);await wait('#plot svg');await click('home');
  assert.equal(requests.length,0);
  await open();
  assert.equal(await p.inputValue('#provider'),'xmu');
  assert.equal(await p.locator('#campusHelp a').first().getAttribute('href'),'https://token.xmu.edu.cn/');
  for(const width of [320,375,430,1280]){
   await p.setViewportSize({width,height:width===320?640:850});
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('#modal').scrollWidth<=document.querySelector('#modal').clientWidth));
  }
  await p.fill('#providerKey',key);await click('testModel');await wait('#connectionStatus.ok');
  assert.equal(requests.at(-1).body.model,'deepseek-v4.1-flash');
  await connect();
  await click('sample');assert.equal(requests.length,1);
  await open();assert.equal(await p.inputValue('#providerKey'),'');
  await p.selectOption('#campusMode','local');await connect();
  await submit(testQuestion);await study();
  assert.equal(requests.length,3);
  assert.equal(requests[1].body.model,'local');
  assert.equal(requests[1].input.suggestion.request.measure,'island_pop');
  assert.equal(requests[2].input.trial.rows,16);
  assert(requests.every(r=>r.url==='https://token.xmu.edu.cn/v1/chat/completions'));
  assert.match(await p.innerText('.studyFinding'),/94.66%.*11.14%/);
  assert.match(await getFile('studyDownload'),/2010.*2025/);
  assert((await getFile('studyTemplate')).includes('常住人口'));
  await p.click('.studyFinding');await wait('#plot svg');
  await p.selectOption('#start','2015');
  await p.waitForFunction(()=>document.querySelector('.studyTabs').innerText.includes('11 行'));
  await p.locator('[data-act=studyTab][data-val=plan]').click();
  await click('studyHandoff');
  const packet=JSON.parse(await getFile('studyJSON'));
  if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(packet),{flag:'wx'});
  assert.equal(packet.format,'luwen.research.v1');assert.equal(packet.plan.request.start,2015);
  assert.deepEqual(Object.keys(packet).sort(),['format','plan','public_only','snapshot']);
  simulate='new';
  await p.fill('#followQ','换一种比较方法');await p.locator('#follow button').click();await wait('[data-act=studyUndo]');
  assert.equal(requests.at(-2).input.previous.request.start,2015);
  assert.match(await p.innerText('.studyPlan'),/替换原来的/);await click('studyUndo');
  assert(!(await p.innerText('.studyPlan')).includes('替换原来的'));
  const before=requests.length;
  await open();await p.selectOption('#campusMode','deepseek-v4.1-flash');await connect();
  await p.fill('#followQ','改成年度变化');await p.locator('#follow button').click();await wait('#sendReview');
  await click('dismiss');assert.equal(requests.length,before);
  await click('home');await submit('学号和姓名不应发送');await wait('#sendReview');await click('dismiss');
  await submit('错误粘贴 '+key);assert.equal(requests.length,before);
  await p.fill('#q','');await p.setInputFiles('#file',{name:'private.csv',mimeType:'text/csv',buffer:Buffer.from('年份,测量值\n2020,6\n2021,8\n2022,10')});
  await wait('.fileinfo');await submit('测量值如何变化？');await wait('#plot svg');
  await click('home');assert.equal(requests.length,before);
  for(const scenario of ['invalid','limited','rogue','partial','broken','echo','401','429','network']){
   simulate=scenario;
   await submit(scenario==='limited'?'本校大学生通勤时间与成绩有关吗？':testQuestion);
   await wait('.studyPlan,[data-view=modelError]');
   assert(!(await p.innerText('body')).includes(key));
   if(scenario==='invalid')assert.equal(await p.locator('.studyFinding').count(),1);
   if(scenario==='limited'){
    assert.equal(await p.locator('.studyFinding').count(),0);
    assert.match(await p.innerText('.studyPlan'),/人群/);
   }
   if(scenario==='rogue'){
    assert.equal(await p.locator('.studyPlan img,.studyPlan [href*="invalid.example"]').count(),0);
    assert.equal(await p.locator('.measureRow .text-source').count(),0);
   }
   if(scenario==='partial')assert.match(await p.innerText('.studyPlan'),/初稿/);
   if(scenario==='401'){await click('offlineOnce');await wait('#plot svg')}
   if(scenario==='429')assert.match(await p.innerText('.waitDesign'),/限流/);
   if(scenario==='network')assert.match(await p.innerText('.waitDesign'),/扩展/);
   await click('home');
  }
  simulate='delay';const initial=requests.length;
  await submit(testQuestion);
  for(let i=0;i<80&&!block;i++)await p.waitForTimeout(25);
  assert(block);await click('stopModel');block();await wait('#q');
  assert.equal(requests.length,initial+1);
  simulate='';await open();await click('disconnect');
  await open();
  const providers=[
   ['deepseek','api.deepseek.com'],['qwen','dashscope.aliyuncs.com'],['openai','api.openai.com'],
   ['claude','api.anthropic.com'],['gemini','generativelanguage.googleapis.com'],['custom','models.example.org']
  ];
  for(const [service,host] of providers){
   await p.selectOption('#provider',service);assert.equal(await p.inputValue('#providerKey'),'');
   if(!await p.inputValue('#modelId'))await p.fill('#modelId','test-model');
   if(service==='custom'){
    const n=requests.length;
    for(const value of ['http://bad.example/v1','https://bad.example/v1?token=x','https://bad.example/v1#test']){
     await p.fill('#endpoint',value);await p.fill('#providerKey',key);await click('testModel');await wait('#connectionStatus.warn');
    }
    assert.equal(requests.length,n);await p.fill('#endpoint','https://models.example.org/v1/');
    assert.equal(await p.inputValue('#providerKey'),'');
   }
   await p.fill('#providerKey',key);await click('testModel');await wait('#connectionStatus.ok');
   const last=requests.at(-1);
   assert.equal(new URL(last.url).host,host);
   if(service==='openai')assert.equal(last.body.store,false);
   if(service==='claude')assert.equal(last.headers['anthropic-version'],'2023-06-01');
   if(service==='custom')assert.equal(last.url,'https://models.example.org/v1/chat/completions');
  }
  await connect();await p.reload();await wait('#q');
  assert.equal(await p.locator('.modelBadge.connected').count(),0);
  assert(!await p.evaluate(k=>JSON.stringify([localStorage,sessionStorage]).includes(k),key));
  assert(!logs.join('').includes(key));
  for(const r of requests){
   assert(!(r.url+JSON.stringify(r.body)).includes(key));
   assert(!r.headers.referer&&!r.headers.cookie);
   assert(r.headers.authorization==='Bearer '+key||r.headers['x-api-key']===key);
  }
  assert.deepEqual(errors,[]);
  console.log('BYOK OK: campus cloud/local, 6 additional providers, private files, review, handoff, undo, samples, cancellation, failures and reload.');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
