// A conversation belongs to one question in this tab. Only the active branch enters a follow-up.
function newThread(){
 return {versions:[],index:-1,trail:[],turns:[],draft:'',mode:'auto',error:'',recipient:null};
}
function saveVersion(){
 const t=S.thread;
 if(!t)return;
 // A local result can become the starting version when a model is connected later.
 if(t.index<0)t.index=0;
 t.versions[t.index]={study:S.study,q:S.q,active:S.active,report:S.report,opts:S.opts,
  only:S.only,guide:S.guide,selection:{...S.selection},exclude:new Set(S.exclude),
  trail:t.trail,recipient:t.recipient};
}
function changeVersion(index){
 const t=S.thread;
 if(!t||S.researchJob||!Number.isInteger(index)||!t.versions[index])return;
 if(t.index===index){scrollTo(0,0);return}
 saveVersion();
 const {trail,recipient,...snapshot}=t.versions[index];
 Object.assign(S,snapshot);
 S.version++;S.input=S.q;t.index=index;t.trail=trail;t.recipient=recipient;t.error='';
 renderAnswer(true);
}
function recordTurn(text,answer,revision=false){
 const t=S.thread;
 const turn={text,answer,model:modelSession.name(),version:revision?t.versions.length+1:null,base:t.index+1};
 t.turns.push(turn);
 t.trail=[...t.trail.slice(-7),turn];
 t.recipient=modelSession.identity();t.draft='';t.error='';S.pending=null;
}
function saveResearch(text,follow,answer){
 if(!follow)S.thread=newThread();
 const t=S.thread;
 if(follow)recordTurn(text,answer,true);
 t.index=t.versions.length;
 t.recipient=modelSession.identity();
 saveVersion();
}
// Only compare levels from the same table, in the same unit, over consecutive years.
function annualPair(r){
 if(r?.kind!=='xiamen'||r.empty||r.monthly||r.compare||r.labels.length!==2||r.points.length<2)return false;
 return r.points.every((row,i)=>row.length===3&&row.every(Number.isFinite)&&Number.isInteger(row[0])&&
   (!i||row[0]===r.points[i-1][0]+1));
}
function annualFacts(r,t){
 if(!annualPair(r))return [];
 const [base,...rest]=r.points;
 const facts=r.labels.map((label,i)=>{
  const col=i+1;
  const years=test=>rest.filter((row,j)=>test(row[col],r.points[j][col])).map(row=>row[0]).join('、')||'无';
  return `${label}：同比下降年份 ${years((a,b)=>a<b)}，同比持平年份 ${years((a,b)=>a===b)}，低于 ${base[0]} 年水平的年份 ${years(a=>a<base[col])}。`;
 });
 // Follow the parent of the selected version, never a later or sibling study.
 const parent=t.trail.find(turn=>turn.version===t.index+1)?.base;
 const old=t.versions[parent-1]?.report;
 if(annualPair(old)&&old.cityKey===r.cityKey&&old.unit===r.unit&&old.labels.every((s,i)=>s===r.labels[i])&&old.points[0][0]!==base[0]){
  const gap=([y,a,b])=>`${y} 年${r.labels[0]}和${r.labels[1]}相差 ${fmt(Math.abs(a-b))}${deltaUnit(r.unit)}`;
  facts.push(`第 ${parent} 版起点 ${gap(old.points[0])}，本版起点 ${gap(base)}。`);
 }
 return facts;
}
function checkAnnualReply(answer,r){
 if(!annualPair(r))return answer;
 const values=new Map(r.points.map(row=>[row[0],row.slice(1)]));
 const island=r.labels.includes('岛内')&&r.labels.includes('岛外');
 const literal=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 // Match an explicit year, column name and source unit. Derived amounts and conversions are separate.
 const amountPattern=new RegExp('((\\d{4})\\s*年\\s*('+r.labels.map(literal).join('|')+')(?:年末)?(?:常住人口|生产总值)?\\s*(?:为|是|达到|有|达|：)?\\s*)(\\d+(?:\\.\\d+)?)(\\s*'+literal(r.unit)+')','g');
 // Replace only unambiguous, contradicted statements. Questions and hypotheticals stay intact.
 return answer.split(/(?<=[。！？\n])/).map(sentence=>{
  if(/假设|如果|若|是否|预测|假如|设想|模拟|[？?]/.test(sentence))return sentence;
  if(r.unit&&!/并非|不是|不等于|误写|并不|举例|示例/.test(sentence)){
   sentence=sentence.replace(amountPattern,(match,prefix,year,label,number,unit)=>{
    const actual=values.get(+year)?.[r.labels.indexOf(label)];
    if(actual==null||+number===actual)return match;
    return prefix+fmt(actual)+unit;
   });
  }
  if(/并非|不曾|没有|并未|增速|增长率|同比增幅/.test(sentence))return sentence;
  const corrections=new Set();
  function check(year,base,sign,both){
   const from=values.get(base),to=values.get(year);
   if(!from||!to||year<=base)return;
   const matches=to.map((x,i)=>Math.sign(x-from[i])===sign);
   if(both?matches.every(Boolean):matches.some(Boolean))return;
   corrections.add(`${base} 至 ${year} 年，`+r.labels.map((label,i)=>to[i]===from[i]?
    `${label}保持在 ${fmt(to[i])}${r.unit}`:
    `${label}从 ${fmt(from[i])}${r.unit}${to[i]>from[i]?'升至':'降至'} ${fmt(to[i])}${r.unit}`).join('，')+'。');
  }
  for(const [,y,group,dir] of sentence.matchAll(/(\d{4})\s*年[，,\s]*(岛内外|岛内[与和、]岛外|两地|两组|两区)(?:常住人口|人口|生产总值)?(?:同时|均|都|双双|同步|一同)(?:同比)?(下降|减少|下跌|上升|增长|增加)/g)){
   if(group.startsWith('岛')&&!island)continue;
   check(+y,y-1,/下|减/.test(dir)?-1:1,true);
  }
  for(const [,years,dir,base] of sentence.matchAll(/((?:\d{4}年?[、和及])*\d{4})年(?:均|都|甚至)?(?:还|略|明显)?(低于|高于)\s*(\d{4})\s*年(?:水平|的水平)/g)){
   for(const year of years.match(/\d{4}/g))check(+year,+base,dir==='低于'?-1:1,false);
  }
  return corrections.size?[...corrections].join('')+(sentence.endsWith('\n')?'\n':''):sentence;
 }).join('');
}
function priorContext(){
 const t=S.thread;
 const previous=S.study?activePlan():{question:S.q.slice(0,2400),request:recipe(S.report)};
 const evidence=publicEvidence(S.report);
 const sources=S.study?S.study.plan.variables.map(v=>sourceMap.get(v.source)).filter(Boolean):
  S.active?.direct?.length?S.active.direct.slice(0,5):S.guide?.refs?.slice(0,5)||[];
 const context={previous,public_only:S.only,evidence,
  verified_fields:S.study?planFields().map(row=>[row.name,checkNote(row)]):undefined,
  joint_coverage:S.study?commonSample(planFields())||undefined:undefined,
  sources:[...new Set(sources.map(s=>s.name))],history:t.trail.map(turn=>({
   user:turn.text.slice(0,750),assistant:turn.answer.slice(0,1200),version:turn.version||undefined
  }))};
 if(evidence&&S.report.kind!=='table'){
  const rows=S.report.rows;
  const facts=annualFacts(S.report,t);
  if(facts.length)evidence.annual=facts;
  context.sample=(rows.length<=16?rows:[...rows.slice(0,3),...rows.slice(-3)]).map(row=>row.slice(0,8));
 }
 return context;
}
function conversationInput(question,mode,context,first){
 const discuss='依据当前方案和证据回答本轮问题。以本轮 input 为准，过往对话只供理解上下文。只使用当前证据中的数值，不虚构结果或原因。仅在用户要求时讨论逐年变化，按 evidence.annual 核对。同比与相对基期比较须分清，起点不同的累计增幅不能直接判断增长变快或变慢。';
 const answerFormat={mode:'answer',answer:'先直接回答，再简述依据。通常两到四句，用户要求详细分析时再展开。'};
 if(mode==='discuss')return {...context,input:question,task:discuss+'只讨论，不修改已有方案。',format:answerFormat};
 const rule=mode==='revise'?'按本轮要求修改方案，返回符合 format 的完整新方案。':'本轮只选一种回答方式。若在询问原因、讨论可行性或比较选择，仅按 answer_format 直接回答并忽略设计要求。只有当用户要求改变方案、补充条件、重新设计或应用刚才建议时，才按 format 返回完整新方案。';
 return {...context,...first,task:rule+discuss,design_task:first.task,
  format:{...first.format,mode:'revise',reply:'用一两句话说明这次准备调整什么，不预告结果。'},
  ...(mode==='auto'?{answer_format:answerFormat}:{})};
}
function readTurn(raw,mode){
 let value;
 try{value=parseDesign(raw)}catch(e){
  if(mode!=='revise'&&!/^\s*[\x60{\[]/.test(raw)&&raw.trim().length>=4)value={mode:'answer',answer:raw};
  else throw e;
 }
 if(mode==='discuss'||(mode==='auto'&&(value.mode==='answer'||(!value.question&&typeof value.answer==='string')))){
  if(typeof value.answer!=='string'||!value.answer.trim()||value.answer.length>6500||!modelSession.secretFree(value.answer))throw new Error('这次没有收到完整的讨论回复，请重试。');
  const answer=value.answer.trim().replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g,' ')
   .replace(/(?:https?:\/\/|www\.)[^\s，。、）]+/gi,'（链接已省略）');
  return {answer:checkAnnualReply(alignMeasure(studyProse(answer),S.report),S.report)};
 }
 return {design:value,summary:typeof value.reply==='string'&&value.reply.trim()?shortText(value.reply,800):''};
}
function threadControls(){
 const t=S.thread;
 if(!t||!t.turns.length)return '';
 const jump=btn('jumpDiscussion',icon('chat',15)+'对话 '+t.turns.length,'','small','回到最近的讨论');
 const menu=t.versions.length>1?select('versionChoice',t.versions.map((_,i)=>[i,'第 '+(i+1)+' 版']),t.index,'选择方案版本'):'';
 return `<div class="versionTools">${jump}${t.index>0?btn('studyUndo',icon('back',14)+'上一版','','small'):''}${menu}
  ${t.index<t.versions.length-1?btn('studyNext',icon('arrow',15),'','square','下一版'):''}</div>`;
}
function discussion(){
 const t=S.thread;
 if(!t.turns.length)return '';
 return `<section id="discussion" aria-label="讨论记录">
  ${t.turns.map((turn,i)=>`<article class="exchange" data-turn="${i}">
   <p class="userTurn">${esc(turn.text)}</p>
   <div class="replyName">${esc(turn.model)}${turn.base&&t.versions.length>1?' · 基于第 '+turn.base+' 版':''}</div>
   <p class="assistantTurn">${esc(turn.answer)}</p>
   ${turn.version?btn('showVersion','第 '+turn.version+' 版 '+(turn.version===t.index+1?'· 当前方案':'')+icon('right',14),turn.version-1,'turnVersion'):''}
  </article>`).join('')}
 </section>`;
}
function campusHelpLink(message){
 return message.includes('跨域')&&message.includes('南强智枢')?' '+downloadBundle('windows','Windows 免安装版')+' · '+downloadBundle('extension','下载鹭问扩展'):'';
}
function followComposer(){
 const t=S.thread;
 const tip=t.mode==='discuss'?'想讨论哪个细节？':t.mode==='revise'?'想把方案改成什么样？':S.study?'继续提问，或说说想怎么改…':'补充要求，或继续提问…';
 return `${discussion()}<form id="follow" class="chatComposer">
  <div id="followError" class="warn" role="alert" ${t.error?'':'hidden'}>${esc(t.error)}${campusHelpLink(t.error)}</div>
  <textarea rows="1" id="followQ" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="4000" aria-label="继续提问" placeholder="${tip}">${esc(t.draft)}</textarea>
  <div class="followActions"><div data-model-slot>${modelSession.badge()}</div>
   ${select('followMode',[['auto','自动'],['discuss','只讨论'],['revise','改方案']],t.mode,'追问方式')}
   <button type="submit" class="square" title="发送" aria-label="发送追问">${icon('send',19)}</button>
  </div></form>`;
}
function fitFollow(){
 const el=$('followQ');if(!el||el.tagName!=='TEXTAREA')return;
 el.style.height='auto';el.style.height=Math.min(142,el.scrollHeight+1)+'px';
}
function bindFollow(){
 const el=$('followQ'),t=S.thread;
 if(!el||!t||!$('followMode'))return;
 const mode=$('followMode');
 mode.onchange=()=>{
  t.mode=mode.value;
  el.placeholder=t.mode==='discuss'?'想讨论哪个细节？':t.mode==='revise'?'想把方案改成什么样？':'继续提问，或说说想怎么改…';
  el.focus();
 };
 el.oninput=()=>{t.draft=el.value;t.error='';$('followError').hidden=true;fitFollow()};
 el.onkeydown=e=>{
  if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229&&!e.shiftKey&&(!matchMedia('(pointer:coarse)').matches||e.ctrlKey||e.metaKey)){
   e.preventDefault();$('follow').requestSubmit();
  }
 };
 if($('versionChoice'))$('versionChoice').onchange=e=>changeVersion(+e.target.value);
 fitFollow();
}
function focusDiscussion(focus=false){
 const el=$('followQ');
 if(!el)return;
 if(focus)el.focus({preventScroll:true});
 const last=document.querySelector('.exchange:last-child');
 const target=focus||!last?$('follow'):last;
 target?.scrollIntoView({block:focus?'end':'start',behavior:'instant'});
}
function waitForFollow(text){
 modelSession.closePicker();
 const form=$('follow');
 if(!form)return;
 S.thread.error='';
 form.setAttribute('aria-busy','true');
 form.innerHTML=`<div class="pendingText">${esc(text.length>130?text.slice(0,130)+'…':text)}</div>
  <div class="progressRow" role="status"><i></i><span id="modelProgress">${S.thread.mode==='revise'?'正在调整方案':'正在思考'}</span>
  ${btn('stopModel','停止','','secondary')}</div>`;
 form.onsubmit=e=>e.preventDefault();
 for(const part of form.parentElement.children)if(part!==form)part.inert=true;
 form.scrollIntoView({block:'nearest'});
}
function returnToFollow(text,error=''){
 const t=S.thread;t.draft=text;t.error=error;S.pending=null;
 renderAnswer();focusDiscussion(true);
}

function contextPreview(){
 const {previous,sources,history,evidence,sample}=priorContext();
 const lines=[previous.question,previous.unit,previous.method,
  ...(previous.variables||[]).map(v=>[roleTitle(v.role),v.name,v.measure,sourceMap.get(v.source)?.name].filter(Boolean).join(' · ')),
  ...(previous.steps||[]),previous.limitation,previous.fallback,
  previous.request?.start&&previous.request?.end?previous.request.start+' 至 '+previous.request.end+' 年':'',sources.join('、')];
 if(evidence)lines.push(evidence.title,evidence.source,evidence.calculation,evidence.scope,evidence.description,
  ...(Array.isArray(evidence.notes)?evidence.notes:[evidence.notes]),...(evidence.annual||[]),evidence.columns.join(' · '),
  ...(sample||[]).map(row=>row.join(' · ')));
 for(const exchange of history)lines.push('你　'+exchange.user,'回复　'+exchange.assistant);
 return '<div>'+lines.filter(Boolean).map(value=>'<p>'+esc(value)+'</p>').join('')+'</div>';
}
