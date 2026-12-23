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
function priorContext(){
 const t=S.thread;
 const previous=S.study?studyPacket().plan:{question:S.q.slice(0,2400),request:recipe(S.report)};
 const evidence=publicEvidence(S.report);
 const sources=S.study?S.study.plan.variables.map(v=>sourceMap.get(v.source)).filter(Boolean):
  S.active?.direct?.length?S.active.direct.slice(0,5):S.guide?.refs?.slice(0,5)||[];
 const context={previous,public_only:S.only,evidence,
  sources:[...new Set(sources.map(s=>s.name))],history:t.trail.map(turn=>({
   user:turn.text.slice(0,750),assistant:turn.answer.slice(0,1200),version:turn.version||undefined
  }))};
 if(evidence&&S.report.kind!=='table'){
  const rows=S.report.rows;
  context.sample=(rows.length<=16?rows:[...rows.slice(0,3),...rows.slice(-3)]).map(row=>row.slice(0,8));
 }
 return context;
}
function conversationInput(question,mode,context,first){
 const discuss='结合当前方案、已核对的证据和最近的对话回答本轮问题。可以解释依据、比较方法或指出不足。只在已给出的实际数据范围内报告数字。不要编造已运行的新结果。过往对话仅供理解上下文。以本轮 input 为准。';
 const answerFormat={mode:'answer',answer:'直接回应问题，按需要分段。只写给用户的回答，最多 1200 字。'};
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
  return {answer};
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
 return message.includes('跨域')&&message.includes('南强智枢')?' '+downloadBundle('extension','下载鹭问扩展'):'';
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
  ...(previous.variables||[]).map(v=>[v.name,v.measure,v.source].filter(Boolean).join(' · ')),
  ...(previous.steps||[]),previous.limitation,previous.fallback,
  previous.request?.start&&previous.request?.end?previous.request.start+' 至 '+previous.request.end+' 年':'',sources.join('、')];
 if(evidence)lines.push(evidence.title,evidence.source,evidence.calculation,evidence.scope,evidence.description,
  ...(Array.isArray(evidence.notes)?evidence.notes:[evidence.notes]),evidence.columns.join(' · '),
  ...(sample||[]).map(row=>row.join(' · ')));
 for(const exchange of history)lines.push('你　'+exchange.user,'回复　'+exchange.assistant);
 return '<div>'+lines.filter(Boolean).map(value=>'<p>'+esc(value)+'</p>').join('')+'</div>';
}
