// Tests never use a real credential. Every external request is intercepted.
const {chromium}=require('playwright-core'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
const {design,reviewed}=require('./responses.cjs');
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
  const menu=async()=>{await click('model');await wait('#modelPicker')};
  const switchCampus=async i=>{await menu();await p.click('[data-act=pickModel][data-val="'+i+'"]')};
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
   if(simulate==='new'&&input.trial){
    response.method='只比较共同覆盖的年份，替换原来的分析方法。';
    response.steps=['核对共同年份。','以 2015 年为基期比较增幅。'];
   }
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
  await menu();await click('manageModels');await p.locator('[data-act=editAccount]').first().click();
  assert.equal(await p.inputValue('#providerKey'),'');
  await click('dismiss');await switchCampus(1);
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
  await p.fill('#followQ','换一种比较方法');await p.locator('#follow [type=submit]').click();await wait('[data-act=studyUndo]');
  assert.equal(requests.at(-2).input.previous.request.start,2015);
  assert.match(await p.innerText('.studyPlan'),/替换原来的/);await click('studyUndo');
  assert(!(await p.innerText('.studyPlan')).includes('替换原来的'));
  const before=requests.length;
  await switchCampus(0);
  await p.fill('#followQ','改成年度变化');await p.locator('#follow [type=submit]').click();await wait('#sendReview');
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
   if(scenario==='network')assert.match(await p.getAttribute('.waitDesign a[data-package=extension]','href'),/luwen-extension\.zip$/);
   await click('home');
  }
  simulate='delay';const initial=requests.length;
  await submit(testQuestion);
  for(let i=0;i<80&&!block;i++)await p.waitForTimeout(25);
  assert(block);await click('stopModel');block();await wait('#q');
  assert.equal(requests.length,initial+1);
  simulate='';await menu();await click('manageModels');await p.locator('[data-act=editAccount]').first().click();
  await click('disconnect');await click('disconnect');
  await open();
  const providers=[
   ['deepseek','api.deepseek.com','deepseek-flash',{thinking:{type:'enabled'},reasoning_effort:'high'}],
   ['qwen','dashscope.aliyuncs.com','qwen-plus',{enable_thinking:true,thinking_budget:8192}],
   ['openai','api.openai.com','gpt-5.4',{reasoning_effort:'high',store:false}],
   ['claude','api.anthropic.com','claude-sonnet-4-6',{thinking:{type:'adaptive'},output_config:{effort:'high'}}],
   ['gemini','generativelanguage.googleapis.com','gemini-2.5-flash',{reasoning_effort:'high'}],
   ['custom','models.example.org','test-model',{}]
  ];
  for(const [service,host,model,params] of providers){
   await p.selectOption('#provider',service);assert.equal(await p.inputValue('#providerKey'),'');
   await p.fill('#modelId',model);
   if(service==='custom'){
    const n=requests.length;
    for(const value of ['http://bad.example/v1','https://bad.example/v1?token=x','https://bad.example/v1#test']){
     await p.fill('#endpoint',value);await p.fill('#modelId','test-model');await p.fill('#providerKey',key);await click('testModel');await wait('#connectionStatus.warn');
    }
    assert.equal(requests.length,n);await p.fill('#endpoint','https://models.example.org/v1/');await p.fill('#modelId','test-model');
    assert.equal(await p.inputValue('#providerKey'),'');
   }
   if(service==='custom')assert(!await p.isVisible('#modelLevel'));
   else await p.selectOption('#modelLevel','high');
   await p.fill('#providerKey',key);await click('testModel');await wait('#connectionStatus.ok');
   const last=requests.at(-1);
   assert.equal(new URL(last.url).host,host);
   assert.equal(last.body.model,model);
   for(const field of ['reasoning_effort','thinking','enable_thinking','thinking_budget','output_config','store'])
    assert.deepEqual(last.body[field],params[field],service+' '+field);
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
