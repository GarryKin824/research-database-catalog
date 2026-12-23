// Deterministic model replies; table lookup, range changes, dialog flow and exports use the real app.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {pathToFileURL}=require('node:url'),{design,reviewed}=require('./responses.cjs');
const school='test-campus-value',api='test-alternate-value';
const question='2010 到 2025 年，厦门岛内和岛外哪里的常住人口增长更快？';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_FOR_TESTING,headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1280,height:820}}),errors=[],calls=[];
  p.setDefaultTimeout(4100);
  p.on('pageerror',e=>errors.push(e.message));
  let mode='',release;
  await p.route(/^https?:/,async route=>{
   const req=route.request(),body=req.postDataJSON(),input=JSON.parse(body.messages.at(-1).content);
   const expected=body.model==='gpt-5.4'?api:school;
   if(req.headers().authorization!=='Bearer '+expected||[api,school].some(k=>req.postData().includes(k)))errors.push('credential mismatch');
   calls.push({body,input});
   if(mode==='delay')await new Promise(resolve=>release=resolve);
   if(mode==='401'||(mode==='brokenReview'&&input.trial))return route.fulfill({status:401,json:{error:api}});
   let response;
   if(input.trial){
    const year=input.plan.request.start;
    response={...reviewed,changes:'本版采用 '+year+' 年为基年。',method:'以 '+year+' 年为基期计算两组常住人口增幅。',
     steps:['核对辖区范围。',mode==='oldBase'?'以 2010 年为基期比较增长率。':'以 '+year+' 年为基期计算增幅。']};
    if(mode==='units'){
     response.sources=['xm-book',null,null];
     response.method='根据厦门市统计年鉴，累计增幅=(2025年-2018年)/2018年，净增人数=2025年-2018年。';
     response.steps.push('净增人数按原表计算（来源编号为null）。');
     response.limitation='派生指标，来源编号置null。只描述差异。';
    }
   }else if(input.format.mode==='answer'||(input.answer_format&&input.input.startsWith('为什么'))){
    response={mode:'answer',answer:mode==='unsafe'?'已过滤 <img src=x onerror=alert(1)> https://invalid.example/':'基期人数不同，增幅可用于比较。\n同时报告净增人数。'};
    if(mode==='directions')response.answer='**按年比较**。2021年岛内外同时下降。个别年份如2021、2022年甚至略低于2015年水平。2022年低于2015年水平。不能认定净迁入。2021年岛内208.5万人。2021年岛外增加12.5万人。';
    if(mode==='hypothetical')response.answer='如果2021年岛内外同时下降，如何核对？2021年岛内外并未同时下降。';
   }else{
    const start=+(input.input.match(/20\d\d/)||[])[0]||2010;
    response={...design,question:start+' 年至 2025 年厦门岛内外常住人口增长差异',request:{...design.request,start}};
    if(mode==='units')response.variables=[
     {...design.variables[0],measure:'年末常住人口，单位为人。'},
     {name:'净增人数',measure:'派生指标：2025年人口-2018年人口，来源编号不填直接文献。'},
     {name:'净增人数换算',measure:'将常住人口从万人换算为人，单位为人。'}
    ];
   }
   return route.fulfill({json:{choices:[{message:{content:JSON.stringify(response)}}]}});
  });
  const click=a=>p.locator('[data-act="'+a+'"]:visible').last().click();
  const wait=selector=>p.waitForSelector(selector);
  const ask=async(text,how='auto')=>{
   await p.selectOption('#followMode',how);await p.fill('#followQ',text);
   await p.click('#follow [type=submit]');
  };
  const version=async n=>p.waitForFunction(n=>document.querySelector('#versionChoice')?.value===String(n-1),n);
  const hasTurns=async n=>p.waitForFunction(n=>document.querySelectorAll('.exchange').length===n,n);
  const confirm=async()=>{await p.click('#connectModel [type=submit]');await p.waitForSelector('#modal',{state:'hidden'})};
  const packet=async()=>{
   await click('studyHandoff');
   const next=p.waitForEvent('download');await click('studyJSON');
   const text=fs.readFileSync(await (await next).path(),'utf8');
   for(const item of [school,api,'基期人数不同','为什么要','上次改动'])assert(!text.includes(item));
   return JSON.parse(text);
  };
  await p.goto(pathToFileURL(path.resolve(__dirname,'../../docs/index.html')).href);
  await click('model');await p.fill('#providerKey',school);await p.selectOption('#modelLevel','high');await confirm();
  await p.fill('#q',question);await p.click('.submit');await wait('.studyPlan');
  assert.equal(calls.length,2);
  assert(calls.every(c=>c.body.reasoning_effort==='high'&&c.body.thinking.type==='enabled'));
  const first=await packet();
  await ask('为什么要看累计增幅？');await hasTurns(1);
  assert.deepEqual(await packet(),first);
  assert.equal(calls.length,3);assert.equal(calls[2].input.evidence.rows,16);
  assert.equal(calls[2].input.sample.length,16);
  await p.fill('#followQ','按照上面的建议改成 2015 到 2025 年。');
  await click('tuneModel');await p.locator('[data-act=setEffort][data-val=low]').click();await p.keyboard.press('Escape');
  assert.match(await p.inputValue('#followQ'),/2015/);
  await p.press('#followQ','Enter');await version(2);
  assert.match(calls[3].input.history[0].assistant,/净增/);
  assert.equal(calls[3].body.reasoning_effort,'low');assert.equal(calls[4].body.reasoning_effort,'low');
  assert.equal(calls[4].input.revision.previous_request.start,2010);
  assert.equal(calls[4].input.trial.rows,11);
  const second=await packet();assert.equal(second.plan.request.start,2015);
  await ask('上次改动会让结论改变吗','discuss');await hasTurns(3);
  assert.equal(calls.length,6);
  assert.equal(calls.at(-1).input.previous.request.start,2015);
  assert.match(calls.at(-1).input.evidence.annual.at(-1),/2010 年.*19\.1万人.*2015 年.*39\.4万人/);
  assert.equal(calls.at(-1).input.history.length,2);
  await ask('取 2019 到 2025 年。','revise');await version(3);
  assert.equal(calls.at(-1).input.trial.rows,7);
  await click('studyUndo');await version(2);assert.deepEqual(await packet(),second);
  await p.selectOption('#versionChoice','0');await version(1);assert.deepEqual(await packet(),first);
  await ask('从第一版继续，用 2012 到 2025 年。','revise');await version(4);
  assert.equal(calls.at(-2).input.previous.request.start,2010);
  assert.deepEqual(calls.at(-2).input.history.map(x=>x.user),['为什么要看累计增幅？']);
  const fourth=await packet();assert.equal(fourth.plan.request.start,2012);
  await p.fill('#followQ','请解释新的时间段。');await click('model');await click('addModel');
  await p.selectOption('#provider','openai');await p.fill('#modelId','gpt-5.4');
  await p.fill('#providerKey',api);await p.selectOption('#modelLevel','medium');await confirm();
  assert.match(await p.inputValue('#followQ'),/新的时间段/);
  const before=calls.length;
  await ask('解释一下选择窗口的代价。','discuss');await wait('#sendReview');
  assert.match(await p.innerText('#modal'),/OpenAI/);
  await p.locator('.contextPreview summary').click();
  assert.match(await p.innerText('.contextPreview'),/2012/);
  assert(!(await p.innerText('.contextPreview')).includes('2019 到 2025 年。'));
  await click('dismiss');assert.equal(calls.length,before);
  await p.click('#follow [type=submit]');await click('approveDesign');await hasTurns(6);
  assert.equal(calls.length,before+1);assert.equal(calls.at(-1).body.model,'gpt-5.4');
  assert.equal(calls.at(-1).body.reasoning_effort,'medium');
  mode='unsafe';await ask('解释第一条','discuss');await hasTurns(7);
  assert.equal(await p.locator('#discussion img,#discussion a').count(),0);
  assert(!(await p.innerText('#discussion')).includes('invalid.example'));
  for(mode of ['401','brokenReview','oldBase']){
   await ask('换成 2020 到 2025 年','revise');await wait('#followError');
   assert.equal(await p.inputValue('#followQ'),'换成 2020 到 2025 年');
   if(mode==='oldBase')assert.match(await p.innerText('#followError'),/2010.+2020.+2025/);
   assert.equal(await p.locator('.exchange').count(),7);
   assert.equal(await p.locator('#versionChoice option').count(),4);
   assert.deepEqual(await packet(),fourth);
  }
  mode='delay';await ask('临时换到 2018 年','revise');await wait('#modelProgress');
  for(let i=0;!release&&i<100;i++)await p.waitForTimeout(20);
  assert(release);await click('stopModel');release();await wait('#followQ');
  assert.equal(await p.inputValue('#followQ'),'临时换到 2018 年');
  assert.deepEqual(await packet(),fourth);
  for(const width of [320,390,768,1280]){
   await p.setViewportSize({width,height:width<=390?610:820});
   await click('model');await wait('#modelPicker');
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   const rect=await p.locator('#modelPicker').boundingBox();
   assert(rect.x>=0&&rect.x+rect.width<=width&&rect.y>=0&&rect.y+rect.height<=p.viewportSize().height);
   await p.keyboard.press('Escape');
  }
  await click('home');assert.equal(await p.locator('.exchange').count(),0);
  mode='';await p.fill('#q',question);await p.click('.submit');await wait('.studyPlan');
  assert(!calls.at(-2).input.previous&&!calls.at(-2).input.history);
  await p.reload();await wait('#q');
  assert(!await p.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('为什么要')));
  await p.fill('#q',question);await p.click('.submit');await wait('#plot svg');
  await click('model');await p.fill('#providerKey',school);await confirm();
  await ask('请改成 2015 到 2025 年。','revise');await wait('#sendReview');
  await click('approveDesign');await version(2);
  assert.equal(calls.at(-2).input.evidence.rows,16);
  await click('studyUndo');await version(1);await wait('#plot svg');
  assert.equal(await p.locator('.studyPlan').count(),0);
  await click('studyNext');await version(2);await wait('.studyPlan');
  assert.equal((await packet()).plan.request.start,2015);
  for(let i=0;i<10;i++){
   await ask('请解释第 '+i+' 处假设。','discuss');await hasTurns(i+2);
  }
  assert.equal(calls.at(-1).input.history.length,8);
  assert.equal(calls.at(-1).input.history[0].user,'请解释第 1 处假设。');
  mode='directions';await ask('解释逐年数据','discuss');await hasTurns(12);
  const lastReply=()=>p.locator('.assistantTurn').last().innerText();
  const answer=await lastReply();
  assert.match(answer,/岛内从 211\.3万人降至 208\.7万人，岛外从 306\.8万人升至 319\.3万人/);
  assert.doesNotMatch(answer,/同时下降|2021、2022年甚至|\*\*/);
  assert.match(answer,/2022年低于2015年水平。不能认定净迁入/);
  assert.match(answer,/2021年岛内208\.7万人。2021年岛外增加12\.5万人/);
  assert.match(calls.at(-1).input.evidence.annual[0],/同比下降年份 2021、2022.+低于 2015 年水平的年份 2022、2023/);
  assert.match(calls.at(-1).input.evidence.annual[1],/同比下降年份 无/);
  mode='hypothetical';await ask('核查假设','discuss');await hasTurns(13);
  assert.match(await lastReply(),/如果2021年岛内外同时下降，如何核对？2021年岛内外并未同时下降/);
  await click('home');mode='units';
  await p.fill('#q','2018 到 2025 年厦门岛内外常住人口累计增幅和净增人数有何不同？');
  await p.click('.submit');await wait('.studyMethod');
  const study=await p.innerText('.studyPlan');
  assert.match(study,/增长 14\.29%，岛内下降 0\.24%/);
  assert.match(study,/岛内减少 0\.5万人，岛外增加 41万人/);
  assert.doesNotMatch(study,/来源编号|null|增长 -|（）。/);
  assert.match(study,/由原表计算/);
  assert.match(study,/厦门经济特区年鉴，累计增幅=\(2025 年值-2018 年值\)\/2018 年值，净增人数=2025 年值-2018 年值/);
  const saved=await packet();
  assert.equal(saved.plan.variables[0].measure,'年末常住人口，单位为万人。');
  assert.match(saved.plan.variables[2].measure,/换算为人，单位为人/);
  assert.doesNotMatch(JSON.stringify(saved.plan),/来源编号/);
  const md=p.waitForEvent('download');await click('studyDownload');
  const prose=fs.readFileSync(await (await md).path(),'utf8');
  assert.doesNotMatch(prose,/来源编号|null/);assert.match(prose,/由原表计算/);
  assert.deepEqual(errors,[]);
  console.log('Conversation OK: discuss, revise, four versions, branch context, preview, switching, undo, cancel, errors, export, fresh study');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
