// Exercise field matching, conflicts and local-only cross-column checks with synthetic plans.
const {chromium}=require('playwright-core');
const path=require('node:path'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const pageUrl=pathToFileURL(path.resolve(__dirname,'../../docs/index.html')).href;
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_FOR_TESTING,headless:true});
 try{
  const p=await b.newPage({viewport:{width:375,height:818}});p.setDefaultTimeout(6500);
  const errors=[],calls=[];
  p.on('pageerror',e=>errors.push(e.message));
  const plan={
   question:'2022 年日本与韩国 PISA 数学表现如何比较？',unit:'一行一名参与学生',method:'按学生分组比较。',
   variables:[['家庭社会经济地位','使用 ESCS'],['性别','取 ST004D01T'],['学校标识','匹配 CNTSCHID'],['抽样权重','取最终权重及 80 个重复权重。'],['家庭收入','原始家庭年收入'],['数学成绩','使用全部似真值。']].map(([name,measure])=>({name,measure,terms:[]})),
   steps:['查代码本。','在学生表内分组。'],limitation:'仅作比较。',fallback:'列出缺失率。',request:null
  };
  await p.route('https://token.xmu.edu.cn/**',async route=>{
   const req=JSON.parse(route.request().postDataJSON().messages.at(-1).content);
   calls.push(req);
   const result=calls.length===1?plan:calls.length===2?{...plan,use_data:false,sources:plan.variables.map(()=>null)}:{mode:'answer',answer:'比较应按样本设计加权。'};
   await route.fulfill({json:{choices:[{message:{content:JSON.stringify(result)}}]}})
  });
  await p.goto(pageUrl);
  const check=async(question,variables)=>p.evaluate(async({question,variables})=>{
   const design={question,unit:'',variables:variables.map(([name,measure])=>({name,measure,terms:[]}))};
   const {checks,context}=studyChecks(design,question,(await loadSeries()).world);
   return checks.map((c,i)=>[c,matchingCandidates(design.variables[i],question,true,context,c).map(s=>s.id)]);
  },{question,variables});
  const dry=await check('2023 年夏季地表温度与建成区的关系，按网格比较',[
   ['白天地表温度','MODIS MOD11A2 8 天合成'],['建成区比例','ESA WorldCover'],['网格编号','同一套投影'],
   ['夜间地表温度','MOD11A2 夜间地表温度'],['气温','现场记录空气温度']]);
  assert.equal(dry[0][0].source,'geo-mod11a2');assert.equal(dry[0][0].table,'MOD11A2');
  assert.equal(dry[1][0].status,'proxy');assert.equal(dry[2][0].status,'derived');assert.deepEqual(dry[2][1],[]);
  assert.match(dry[3][0].code,/Night/);assert(!dry[4][0]);
  const [baseline]=await check('2023 年夏季地表温度与建成区的关系',[['建成区比例','建成面积除以有效陆地面积']]);
  assert.equal(baseline[0].source,'geo-esri');assert.equal(baseline[0].status,'proxy');
  const [x,y]=await check('2015 至 2024 年凌星和径向速度发现的系外行星',[['公转周期','取默认解'],['观测参数','pl_rade 和 pl_bmasse']]);
  assert.equal(x[0].source,'tech-nasa');assert.match(x[0].sample,/凌星 [0-9]+\/[0-9]+.*径向速度/);
  assert.match(y[0].code,/pl_rade.*pl_bmasse/);assert.match(y[0].note,/半径 \d+\/\d+/);
  const [art]=await check('2001 到 2010 年 MoMA 入藏记录',[['女性创作者作品占比','连接性别']]);
  assert.match(art[0].sample,/性别/);assert.equal(art[0].status,'partial');
  const [bad]=await check('PISA 2018 参测学生',[['数学成绩','数学成绩']]);
  assert.equal(bad[0].status,'gap');assert.deepEqual(bad[1],[]);
  const [china]=await check('2022 年中国大陆 PISA 数学成绩',[['数学成绩','各个似真值']]);
  assert.equal(china[0].status,'gap');
  const [annual,change]=await check('日本 2005 至 2015 年 WDI 总和生育率',[['总和生育率','原值'],['总和生育率年度变化','相邻年之差']]);
  assert.match(annual[0].sample,/11\/11/);assert.match(change[0].sample,/10\/10/);
  const [regional]=await check('各省 2005 到 2015 年人均 GDP',[['人均 GDP','WDI NY.GDP.PCAP.KD']]);
  assert(!regional[0]);assert(!regional[1].includes('ext-world-bank-wdi'));
  const [vix]=await check('2010 到 2012 年 VIX',[['VIX 指数','日收盘价']]);
  assert.equal(vix[0].code,'CLOSE');assert.match(vix[0].sample,/原表记录/);
  const [part]=await check('2010 到 2020 年标普 500 日值',[['标普 500 指数','日收盘价']]);
  assert.equal(part[0].status,'partial');
  const click=act=>p.locator('[data-act="'+act+'"]:visible').first().click();
  await click('model');await p.fill('#providerKey','temporary-example-value');await p.click('#connectModel [type=submit]');
  await p.fill('#q',plan.question);await p.click('.submit');await p.waitForSelector('.studyPlan');
  assert.equal(calls.length,2);
  assert.deepEqual(calls[1].candidates.map(xs=>xs.map(a=>a[0])),[['rd-pisa'],['rd-pisa'],['rd-pisa'],['rd-pisa'],[],['rd-pisa']]);
  assert.match(await p.innerText('#byField'),/JPN|ESCS/);
  assert.match(await p.innerText('#byField'),/未找到适用数据/);
  await click('checkSample');
  const privateText='private-sample-only';
  const fill=async body=>p.setInputFiles('#sampleFile',{name:'sample.csv',mimeType:'text/csv',buffer:Buffer.from(body)});
  await fill('ESCS,ST004D01T,CNTSCHID,PV1MATH,'+privateText+'\n0,1,1,420,1\nNA,2,3,400,3\n1,,3,400,2');
  await p.waitForFunction(()=>document.querySelector('#sampleStatus')?.innerText.includes('3/6'));
  assert.match(await p.innerText('#sampleStatus'),/同时非空 1\/3/);
  assert.match(await p.innerText('#sampleRows'),/缺 PV2MATH/);
  await p.locator('#sampleRows select').nth(4).selectOption('4');
  assert.match(await p.innerText('#sampleStatus'),/4\/6/);
  assert(await p.evaluate(()=>document.querySelector('#detailBody').scrollWidth<=document.querySelector('#detailBody').clientWidth+1));
  assert(!await p.evaluate(x=>JSON.stringify(priorContext()).includes(x)||studyMarkdown().includes(x)||JSON.stringify(studyPacket()).includes(x),privateText));
  await fill('ESCS,ST004D01T\n1,1\n,\n\n2,2\n"",\n');
  await p.waitForFunction(()=>document.querySelector('#sampleStatus')?.innerText.includes('同时非空 2/4'));
  await fill('a,a\nx,y');
  await p.waitForFunction(()=>document.querySelector('#sampleStatus')?.innerText.includes('重复'));
  await click('dismiss');await p.selectOption('#followMode','discuss');await p.fill('#followQ','如何加权？');await p.click('#follow [type=submit]');
  await p.waitForSelector('.exchange');
  assert.equal(calls.length,3);assert(!JSON.stringify(calls).includes(privateText));
  assert.deepEqual(errors,[]);
  console.log('Field checks, geography, date coverage, sample privacy, conversation and mobile layout OK');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
