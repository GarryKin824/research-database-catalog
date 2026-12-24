// Test matching, sample counts and evidence switching through the actual UI and stdio server.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process'),path=require('node:path'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'../..');
const server=path.resolve(process.argv[2]||path.join(root,'.agents/skills/research-database-catalog/scripts/mcp_server.py'));
const url=process.argv[3]||pathToFileURL(path.join(root,'docs/index.html')).href;
const plan=(question,pairs)=>({question,unit:'每条记录一行',method:'比较原表',steps:['提取数据。'],
 limitation:'按证据范围分析。',fallback:'核对备选资料。',request:null,
 variables:pairs.map(([name,measure])=>({name,measure,terms:[]}))});
const sets=[
 [plan('2017–2018 年 NHANES 20岁及以上的问卷与体测',[
  ['用药','BPQ050A'],['族裔','RIDRETH3'],['测量','BMXBMI'],['年龄','RIDAGEYR'],['性别','RIAGENDR'],['首次收缩压','BPXSY1']]),
  {columns:['BPQ050A','ridreth3','unused'],rows:[['1','7','unrelated-private'],['7','1',''],['2','5',''],['9.0','1',''],['0','1',''],['','7','']]}],
 [plan('2021–2023 年 NHANES 体检信息',[['用药','目前是否服用降压药'],['吸烟史','一生是否吸过100支烟'],['用药原始列','降压药 BPQ050A'],['测量','BPQ999 降压药']])],
 [plan('检验 GBIF 物种坐标精度',[['经纬度','十进制度'],['精度','坐标不确定性']]),
  {columns:['decimalLatitude','decimalLongitude','coordinateUncertaintyInMeters'],rows:[['1','2','3'],['91','-10','5'],['42','15','-1'],['60','','3']]}],
 [plan('逐日气象站积雪和风速',[['雪深','积雪深度'],['平均风速','逐日平均风速']]),
  {columns:['SNWD','AWND'],rows:[['0','0'],['-9999','3'],['5','NaN'],['4','bad']]}],
 [plan('学术论文的被引次数与出版机构',[['引用量','累计被引次数'],['出版机构','原始出版商']])],
 [plan('近代报纸影像研究',[['广告面积','从原版影像编码'],['广告价目','版面容量与价目']])],
 [plan('民事一审文书的审理周期',[['法院','受理法院'],['审理周期','立案日期和结案日期']])],
 [plan('大都会艺术博物馆的馆藏',[['作者国籍','作者国籍'],['名称','作品名称'],['编号','馆内编号']])],
 [plan('比较晶体分类',[['空间群号','国际表空间群编号'],['晶胞参数','晶胞参数']]),
  {columns:['symmetry.number','_cell_length_a','_cell_length_b','_cell_length_c'],rows:[['230','1','1','1'],['231','1','1','1']]}],
 [plan('不同口径的外汇价格',[['汇率','美元兑人民币中间价或即期汇率'],['收盘价','美元兑人民币即期汇率日收盘价']])],
 [plan('美国各法院的民事判决',[['法庭','受理法院名称']])],
];
function mcp(){
 const input=[['initialize',{protocolVersion:'2025-06-18'}],
  ...sets.map(([plan,sample])=>['tools/call',{name:'luwen_study',arguments:{plan,sample}}])];
 const r=spawnSync(process.platform==='win32'?'py':'python3',[...(process.platform==='win32'?['-3.12']:[]),'-X','utf8',server],
  {encoding:'utf8',maxBuffer:12*1024*1024,timeout:60000,input:input.map(([method,params],id)=>JSON.stringify({jsonrpc:'2.0',id,method,params})).join('\n')+'\n'});
 assert.equal(r.status,0,String(r.error||r.stderr));
 assert(!r.stdout.includes('unrelated-private'));
 return r.stdout.trim().split('\n').slice(1).map(line=>{
  const {result,error}=JSON.parse(line);assert(!error&&!result.isError,JSON.stringify(error||result.content).slice(0,180));return result.structuredContent;
 });
}
(async()=>{
 const reports=mcp();
 assert.equal(reports.length,sets.length);
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_FOR_TESTING});
 try{
  const p=await browser.newPage({viewport:{width:375,height:812}}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(14000);
  await p.goto(url);
  const web=await p.evaluate(async sets=>{
   const world=(await loadSeries()).world;
   return sets.map(([plan,sample])=>{
    const {checks,context}=studyChecks(plan,plan.question,world);
    constrainSources(plan,context,checks,false);
    const routes=plan.variables.map((v,i)=>matchingCandidates(v,context.subject,false,context,checks[i]).map(s=>s.id));
    const records=checks.map(p=>p?sourceRecords(p):[]);
    const joint=sourcing.overlap(checks,plan.question+' '+plan.unit);
    let stats;
    if(sample){
     const find=sampleMatcher(sample.columns);
     const items=checks.map(evidence=>sampleRules({evidence})).map(rules=>({rules,ids:rules.map(find)}))
      .filter(o=>o.rules.length&&!o.ids.includes(-1));
     stats=sampleStats(sample.rows,items);
    }
    return {records,routes,joint,stats};
   });
  },sets);
  for(const [n,report] of reports.entries()){
   const label=sets[n][0].question;
   assert.deepEqual(web[n].joint,report.joint_coverage||null,label);
   for(const [i,r] of report.routes.entries()){
    const fromMcp=[r.field_check,...r.candidates.map(s=>s.field_check)].filter(x=>x?.source);
    assert.deepEqual(web[n].routes[i],r.candidates.map(s=>s.id),label);
    assert.deepEqual(web[n].records[i],fromMcp,label+' '+i);
   }
   if(report.sample_check){
    const stats=web[n].stats,s=report.sample_check;
    assert.equal(s.matched,stats.fields.length,label);
    assert.equal(stats.valid,s.joint_valid,label);
    assert.equal(stats.nonempty,s.joint_nonempty,label);
    for(const [j,r] of s.fields.filter(x=>x.matched).entries())for(const [k,v] of Object.entries(stats.fields[j]))assert.equal(r[k],v,label);
   }
  }
  assert.equal(web[0].joint.valid,1563);
  assert.equal(web[0].stats.valid,1);
  assert.equal(web[1].records[0][0].code,'BPQ150');
  for(const i of [2,3])assert(!web[1].records[i][0].code);
  assert.equal(web[2].records[1][0].probe.counts.coordinateUncertaintyInMeters,14);
  assert.equal(web[2].stats.valid,1);assert.equal(web[3].stats.valid,1);
  assert.equal(web[5].records[0][0].status,'extract');
  assert.equal(web[6].records[1][0].status,'incomplete');
  assert.equal(web[7].records[0][0].probe.counts.artistNationality,4);
  assert.equal(web[8].stats.valid,1);assert.equal(web[9].records[0][0].status,'choose');
  assert.deepEqual(web[10].routes[0],[]);
  const design=sets[4][0];
  await p.route('https://token.xmu.edu.cn/**',async route=>{
   const input=JSON.parse(route.request().postDataJSON().messages.at(-1).content);
   const out=input.trial?{...design,use_data:false,sources:[null,null]}:design;
   return route.fulfill({json:{choices:[{message:{content:JSON.stringify(out)}}]}});
  });
  await p.click('[data-act=model]');await p.fill('#providerKey','test-only-value');
  await p.click('#connectModel [type=submit]');await p.fill('#q',design.question);await p.click('.submit');
  await p.waitForSelector('.studyPlan');
  const detail=p.locator('#byField .fieldProof').last();
  await detail.locator('summary').click();
  await p.waitForFunction(()=>{
   const details=document.querySelector('#byField .fieldProof[open]'),composer=document.querySelector('#follow.chatComposer');
   return details&&composer&&details.getBoundingClientRect().bottom<=composer.getBoundingClientRect().top;
  });
  async function pick(id){
   await p.locator('[data-act="chooseStudySource"][data-val="0"]').click();
   await p.locator('[data-act="changeStudySource"][data-val="0|'+id+'"]').click();
   return p.evaluate(()=>({text:checkNote(planFields().find(r=>r.key==='0')),md:studyMarkdown(),id:studyPacket().plan.variables[0].source}));
  }
  const right=await pick('tech-cr');
  assert.match(right.text,/is-referenced-by-count/);assert.doesNotMatch(right.text,/cited_by_count/);
  assert.equal(right.id,'tech-cr');assert.match(right.md,/is-referenced-by-count/);
  const left=await pick('tech-oa');
  assert.match(left.text,/cited_by_count/);assert.doesNotMatch(left.text,/is-referenced-by-count/);
  assert.equal(left.id,'tech-oa');
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);
  console.log('11 studies, source-specific records, sample validation and mobile switching OK.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
