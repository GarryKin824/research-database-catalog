// Cross-runtime regression: load the actual HTML and call the stdio MCP server.
// Optional arguments are a packaged MCP entry point and an alternative page URL.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
const cases=JSON.parse(fs.readFileSync(path.join(root,'tests/sourcing.json'),'utf8'));
const server=path.resolve(process.argv[2]||path.join(root,'.agents/skills/research-database-catalog/scripts/mcp_server.py'));
const url=process.argv[3]||pathToFileURL(path.join(root,'docs/index.html')).href;
const plans=cases.map(([question,unit,fields])=>({
 question,unit,variables:fields.map(([name,measure,id,code,mode='lookup',terms=[]])=>({name,measure,terms,mode})),
 method:'以原表为准。',steps:['核对原始记录。'],limitation:'可用范围待查。',fallback:'查阅资料说明。',request:null
}));
function protocol(calls){
 const lines=[['initialize',{protocolVersion:'2025-06-18'}],...calls.map(([name,args])=>['tools/call',{name,arguments:args}])]
 .map(([method,params],id)=>JSON.stringify({jsonrpc:'2.0',id,method,params})).join('\n')+'\n';
 const win=process.platform==='win32';
 const r=spawnSync(win?'py':'python3',[...(win?['-3.12']:[]),'-X','utf8',server],
  {input:lines,encoding:'utf8',maxBuffer:8*1024*1024,timeout:120000});
 assert.equal(r.status,0,String(r.error||r.stderr).slice(-500));
 const replies=r.stdout.trim().split('\n').map(JSON.parse);
 assert.equal(replies.length,calls.length+1);
 return replies.slice(1).map(({result,error})=>{
  assert(!error&&!result.isError,JSON.stringify(error||result.content).slice(0,230));return result.structuredContent;
 });
}
const extra={...plans.at(-1),variables:[
 {name:'题名核对',measure:'查原始著录',terms:[],databases:['Crossref']},
 {name:'外部材料',measure:'按研究地区查访档案',terms:[],databases:['Other Archive','https://invalid.example','<b>bad</b>']},
 {name:'已知库',measure:'按库名查',terms:['iFinD','Choice']},
 {name:'实地记录',measure:'现场访谈获得职业信息',mode:'collect',terms:['家庭收入']},
 {name:'自采记录',measure:'按调查安排记录气象站日降水量',mode:'manual',terms:[]}
]};
const inputs=[...plans.map(plan=>({plan})),{plan:extra},{plan:plans[0],public_only:true},{plan:extra,public_only:true}];
const replies=protocol([...inputs.map(x=>['luwen_study',x]),
 ['luwen_study',{plan:plans[0],exclude:['13542762','16044525']}],
 ['luwen_sources',{query:'iFinD'}],['luwen_sources',{query:'Choice'}],
 ['luwen_wish',{query:'比较美联储降息预期与A股指数的变化'}]]);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_FOR_TESTING,headless:true});
 try{
  const p=await browser.newPage({viewport:{width:375,height:824}});
  p.setDefaultTimeout(10000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url);
  const web=await p.evaluate(async inputs=>{
   const world=(await loadSeries()).world;
   return inputs.map(({plan,public_only=false})=>{
    const {context,checks}=studyChecks(plan,plan.question,world);
    constrainSources(plan,context,checks,public_only);
    return plan.variables.map((v,i)=>{
     const ids=matchingCandidates(v,context.subject,public_only,context,checks[i]).map(s=>s.id);
     return {ids,code:checks[i]?.code||'',status:checks[i]?.status||'unchecked'};
    });
   });
  },inputs);
  let total=0;
  for(const [n,rows] of web.entries())for(const [i,row] of rows.entries()){
   const native=replies[n].routes[i],label=inputs[n].plan.question+' / '+native.name;
   const ids=native.candidates.map(s=>s.id);
   assert.deepEqual(row.ids,ids,label);
   assert.equal(row.code,native.field_check.code||'',label);
   assert.equal(row.status,native.field_check.status,label);
   if(n<cases.length){
    const [, ,expected,code]=cases[n][2][i];
    if(expected==='16043725'&&!row.ids.includes(expected)){
     // Time-limited institutional trials can expire.
     assert(row.ids.includes('cn-swi'));
    }else assert.equal(row.ids[0]||'',expected,label);
    if(code)assert(row.code.includes(code),label);
    total++;
   }
  }
  const [,only,restricted]=web.slice(-3);
  assert(!only.flatMap(r=>r.ids).some(id=>/^\d+$/.test(id)));
  assert.equal(only[0].ids[0],'cn-csi');
  assert.equal(only[0].code,'');
  assert(!restricted[2].ids.length);
  assert.equal(web.at(-3)[0].ids[0],'tech-cr');
  assert.deepEqual(replies[plans.length].routes[1].unverified_names,['Other Archive']);
  assert.deepEqual(await p.evaluate(()=>{
   const plan={variables:[{name:'待核条目',measure:'原始著录',terms:[],databases:['Other Index','Sample Center','Archive XYZ']}]};
   constrainSources(plan,{},[null],false,[['Crossref']]);
   return plan.variables[0].databases;
  }),['Crossref','Other Index','Sample Center']);
  assert(!replies[plans.length+2].routes[1].unverified_names);
  assert(!replies[plans.length+2].plan.variables[1].databases);
  assert.equal(replies[plans.length].plan.variables[4].mode,'manual');
  assert.equal(replies[plans.length].plan.variables[1].databases.length,1);
  const [chosen]=protocol([['luwen_study',{plan:{...plans[0],variables:[
    {...plans[0].variables[0],role:'y',source:'16044525'}
  ]}}]]);
  if(chosen.plan.variables[0].source){
   assert.equal(chosen.plan.variables[0].role,'y');
   assert.equal(chosen.routes[0].candidates[0].id,'16044525');
   assert(!chosen.routes[0].field_check.code);
  }
  assert(web.at(-3).slice(3).every(r=>!r.ids.length));
  assert(!web[1][0].ids.includes('ext-fred'));
  assert(!web[3][1].ids.includes('geo-ghcn'));
  const [excluded,ifind,choice,wish]=replies.slice(-4);
  assert(excluded.routes.every(row=>row.candidates.every(s=>!['13542762','16044525'].includes(s.id))));
  for(const r of [ifind,choice])assert(!r.other_sources.some(s=>['13543072','13544772'].includes(s.id)));
  assert(wish.items.some(t=>t.id==='expect')&&!wish.items.some(t=>t.id==='rate'));
  assert(wish.items.some(t=>t.id==='cn-index'));
  // Exercise both untrusted model turns through the UI, with no live account.
  let calls=0;
  const design={...extra,variables:extra.variables.slice(0,4)};
  await p.route('https://token.xmu.edu.cn/**',async route=>{
   const input=JSON.parse(route.request().postDataJSON().messages.at(-1).content);
   calls++;
   if(!input.trial)assert(input.format.variables[0].databases);
   else assert.equal(input.candidates[0][0][0],'tech-cr');
   const output=input.trial?{...design,use_data:false,sources:[null,null,'13543072',null],
    additional_databases:[[],['OpenAlex'],[],[]]}:design;
   await route.fulfill({json:{choices:[{message:{content:JSON.stringify(output)}}]}});
  });
  await p.click('[data-act=model]');await p.fill('#providerKey','test-only-value');await p.click('#connectModel [type=submit]');
  await p.fill('#q',design.question);await p.click('.submit');await p.waitForSelector('.studyPlan');
  const report=await p.innerText('#byField');
  assert.match(report,/OpenAlex/);assert.match(report,/目录外线索（未核实） Other Archive/);
  assert.doesNotMatch(report,/invalid.example|bad|SciFinder|CHOICE OAT/);
  assert(!await p.locator('#byField a[href*="invalid"]').count());
  assert.equal(calls,2);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const packet=await p.evaluate(()=>studyPacket());
  const again=protocol([['luwen_study',{plan:packet.plan,public_only:packet.public_only}]])[0];
  assert.equal(again.routes[1].candidates[0].id,'tech-oa');
  assert.equal(again.routes[3].status,'collect');
  assert.deepEqual(errors,[]);
  console.log(cases.length+' cases, '+total+' fields, identical browser/MCP rankings & checks. Public-only, exclusions, proposals, handoff and collection OK.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
