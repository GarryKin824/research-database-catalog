// One field model powers the variable list, the download-by-source view, and exports.
const roleNames={x:'X 解释变量',y:'Y 结果变量',control:'控制变量',group:'分组',mediator:'中介变量',
 moderator:'调节变量',instrument:'工具变量',id:'匹配键',indicator:'指标'};
const roleTitle=id=>Object.hasOwn(roleNames,id)?roleNames[id]:'';
function variableRole(raw,name,question,measure='',topic=null){
 const aliases={x:/^(?:x[0-9]*|解释变量|自变量|处理变量|暴露变量|核心解释变量|independent)$/,
  y:/^(?:y[0-9]*|结果变量|因变量|被解释变量|结局变量|dependent|outcome)$/,
  control:/^(?:control[s]?|控制(?:变量|项)?|协变量|混杂因素)$/,group:/^(?:分组(?:变量)?|group)$/,
  mediator:/^(?:mediator|中介(?:变量)?)$/,moderator:/^(?:moderator|调节(?:变量)?)$/,
  instrument:/^(?:instrument|iv|工具变量)$/,id:/^(?:id|匹配键|标识符|对齐键)$/,indicator:/^(?:指标|indicator)$/};
 const explicit=typeof raw==='string'?norm(raw).split(/[\s:：(（·/]/)[0]:'';
 const label=norm(name).match(/^(?:[（(【[])?(核心解释变量|自变量|被解释变量|因变量|结果变量|控制变量|协变量|分组变量|中介变量|调节变量|工具变量|解释变量|[xy]\d*)(?=$|[\s:：.、）)\]】（(])/i)?.[1];
 for(const [id,pattern] of Object.entries(aliases))if(pattern.test(explicit)||pattern.test(label||''))return id;
 if(/分组$|分组变量/.test(name))return 'group';
 if(/控制变量|作为控制项/.test(name)||/^(?:作为|用作|用于)?控制变量/.test(measure))return 'control';
 if(!/影响|导致|促进|提高|改变|减少|降低|提升|改善|增加|造成|缓解|决定|带来|作用|使得/.test(question))return '';
 const pair=extractRelations(norm(question));
 if(pair.length!==2)return '';
 const inferred=topic||pathsFor(name,question)[0];
 const words=inferred?[inferred.label,...inferred.words]:[name];
 const sides=pair.map(q=>words.some(w=>key(w).length>1&&key(q).includes(key(w)))||
   (inferred&&pathsFor(q,question).some(t=>t.id===inferred.id)));
 return sides[0]===sides[1]?'':sides[0]?'x':'y';
}
function planFields(guide=null){
 const rows=guide?guide.routes.map(({t,choices,active,role,evidence})=>({
  evidence:S.selection[t.id]==='own'?null:selectProof(evidence,active),proofs:sourceRecords(evidence),
  key:t.id,name:t.label,mode:t.mode,measure:t.metric||'',choices,role,path:t,selected:active,
  picked:!!active&&S.selection[t.id]===active.id,own:S.selection[t.id]==='own',local:true
 })):S.study.plan.variables.map((v,i)=>{
  const {routes,plan}=S.study;
  const selected=routes[i].find(s=>s.id===v.source);
  const own=(v.mode==='collect'||v.mode==='manual')&&!selected;
  const derived=!own&&computedMeasure(v,S.report);
  const path=fieldPath(v,[plan.question,plan.unit,S.q].join(' '));
  const leads=own||derived||S.only||S.study.checks?.[i]?[]:sourcing.leads(v);
  const proof=S.study.checks?.[i];
  return {...v,leads,key:String(i),selected,own,derived,path,choices:routes[i],proofs:sourceRecords(proof),evidence:own?null:selectProof(proof,selected),
   picked:!!selected,local:false};
 });
 // Preserve the protocol order and original indices for reviews, version history and Agent handoff.
 const x=rows.find(r=>r.role==='x'),y=rows.find(r=>r.role==='y');
 const rank=r=>r===x?0:r===y?1:({x:2,y:2,mediator:3,moderator:3,instrument:3,group:4,control:5,id:6}[r.role]??7);
 return rows.sort((a,b)=>rank(a)-rank(b));
}
function shownSources(row){
 if(row.own||row.derived&&!row.selected)return [];
 if(row.selected&&!row.local&&row.evidence&&!row.evidence.alternatives)return [row.selected];
 return [...new Set([row.selected,...row.choices].filter(Boolean))].slice(0,2);
}
function seriesInfo(row,s){
 const p=proofFor(row,s);
 if(p?.alternatives)return {name:p.table||s.name,url:p.url||(s.id==='ext-fred'?p.proof:s.direct||s.url),note:''};
 if(p?.url)return {name:p.table,url:p.url,note:''};
 if(p)return {name:p.source==='ext-world-bank-wdi'?'世界银行 WDI':s.name,url:p.source==='ext-world-bank-wdi'&&p.code!=='date'?p.proof:s.direct||s.url,note:''};
 const access=fieldAccess(row.path,s);
 return {name:access?.name||s.name,url:access?.url||s.direct||s.url,note:access?.note||'',archive:access?.archive};
}
function roleMark(role){
 const label=roleTitle(role);
 if(!label||role==='indicator')return '';
 return `<span class="roleMark role-${role}">${esc(label)}</span>`;
}
function measureText(text){
 if(!text)return '';
 const p='<span class="measureText">'+esc(text)+'</span>';
 return Array.from(text).length<=54?p:
  `<details class="longMeasure"><summary title="展开或收起测量口径">${p}${icon('down',14)}</summary></details>`;
}
function evidenceLine(row){
 if(row.local&&!row.evidence||row.own||row.derived)return '';
 const p=row.evidence,chosen=row.selected;
 if(!p||chosen&&!proofFor(row,chosen))return chosen?'<small class="fieldNote">字段与样本范围待核实</small>':'';
 if(!p.source&&p.status==='derived')return '<small class="fieldNote">'+esc(proofLabels.derived+' · '+p.note)+'</small>';
 const parts=p.parts||[],hasCounts=parts.some(i=>i.rows!=null);
 const summary=hasCounts?(parts.length===1?'原表有效 '+parts[0].valid+'/'+parts[0].rows+' 行':proofLabels[p.status]):p.sample||proofLabels[p.status];
 const warn=p.warning||['gap','partial','proxy','incomplete','choose','unresolved','filtered'].includes(p.status);
 const focus=p.status==='incomplete'?parts.filter(i=>['unresolved','incomplete'].includes(i.status)):parts;
 const caption=p.warning||p.code||focus.map(i=>i.label).join('、');
 const detail=parts.length>1?parts.map(i=>{
  const label=i.code||i.label,flag=i.valid!=null?'有效 '+i.valid+'/'+i.rows+' 行':i.status==='unresolved'?'待补':proofLabels[i.status];
  return '<div class="proofItem"><strong>'+esc(label)+'</strong> · '+esc(flag)+' '+out(i.proof,'依据','small')+
   '<br>'+esc(i.note)+(i.example?'<br>'+esc(i.example):'')+'</div>';
 }).join('')+(hasCounts?'各列分开计数，合并后需重新检查。':''):
  esc(p.note)+(parts[0]?.fields?'<br>可查标签 '+esc(parts[0].fields.join('、')):'')+(parts[0]?.example?'<br>'+esc(parts[0].example):'');
 return `<details class="fieldProof${warn?' caution':''}"><summary><span>${esc(summary)}</span> ${esc(caption)}${icon('down',14)}</summary>
  ${p.table?'<strong>'+esc(p.table)+'</strong>':''}${parts.length>1&&p.status==='choose'?' · 先确定一种口径。':''}${parts.length===1&&p.warning&&p.code?' · '+esc(p.code):''}${parts.length<=1&&p.table?' · ':''}${detail}
  ${p.probe?'<div class="probe">'+esc(probeText(p.probe))+' '+p.probe.urls.map((url,i)=>out(url,p.probe.urls.length>1?'样本 '+(i+1):'查看样本','small')).join(' ')+'</div>':''}
  ${p.join?'<br>匹配用 '+esc(p.join):''} ${p.proof&&parts.length<2?out(p.proof,'字段依据','small'):''}</details>`;
}
function fieldRow(row){
 const list=shownSources(row);
 const act=row.local?'alt':'chooseStudySource';
 const label=!list.length?'查找数据库':row.picked?'换库':row.choices.length>2?row.choices.length+' 个库':'选库';
 const change=row.evidence?.status==='derived'&&!row.evidence.source?'':btn(act,label+icon('down',13),row.key,'chooseDB',row.name+'，'+label);
 let links='';
 if(list.length){
  links=list.map((s,i)=>{
   const a=seriesInfo(row,s),picked=row.selected===s&&row.picked;
   const tag=picked?'<span class="picked" title="已选" aria-label="已选">'+icon('check',14)+'</span>':
    (i===0?'<span class="choiceKind">候选</span>':'<span class="choiceKind">备选</span>');
   return `<div class="fieldSource${i?' secondarySource':''}">${tag}${out(a.url,a.name,'openField')}
    <span class="accessNote">${esc(isPublic(s)?'公开':s.kind==='馆藏'&&!s.until?'厦大馆藏':statusOf(s))}</span></div>`;
  }).join('');
  const note=seriesInfo(row,list[0]).note;
  if(note)links+=`<span class="fieldNote">${esc(note)}</span>`;
  if(row.picked)links+=toolButton(row.selected,true);
 }
 const input=row.evidence&&!row.evidence.source&&row.evidence.status==='derived'?'':row.derived?btn('studyTab','由原表计算'+icon('right',14),'evidence','originalData'):
  row.own||row.local&&!list.length&&row.mode==='collect'?'<span class="recordData">自行采集</span>':
  !list.length&&!row.leads?.length?'<span class="recordData">'+(row.evidence?.status==='gap'?'未找到适用数据':row.evidence?'当前筛选未包含此库':'来源待查证')+'</span>':'';
 return `<div class="measureRow${row.local?' route':''}" data-field="${esc(row.key)}">
  <div class="fieldTitle">${roleMark(row.role)}<h4>${esc(row.name)}</h4>${row.mode==='calculate'&&!row.derived&&row.evidence?.status!=='derived'?'<span class="formulaTag">需计算</span>':''}</div>
  <div class="fieldMeasure">${measureText(row.measure)}</div>
  <div class="fieldLinks">${links}${input}${evidenceLine(row)}${row.leads?.length?'<span class="fieldNote">目录外线索（未核实） '+esc(row.leads.join('、'))+'</span>':''}</div>${change}</div>`;
}
function groupedSources(fields){
 const byId=new Map(),left=[];
 for(const row of fields){
  // Count a chosen database once. Unassigned fields stay candidates, never silently assigned.
  const sources=row.picked?[row.selected]:shownSources(row);
  if(!sources.length){left.push(row);continue}
  for(const source of sources){
   if(!byId.has(source))byId.set(source,[]);
   byId.get(source).push(row);
  }
 }
 return [...byId].sort((a,b)=>b[1].length-a[1].length).map(([s,rows])=>{
  const entries=rows.map(r=>{
   const a=seriesInfo(r,s);
   return `<li>${roleMark(r.role)}<strong>${esc(r.name)}</strong>${r.picked?'':'<span class="choiceKind">候选</span>'}
    ${a.url!==(s.direct||s.url)?out(a.url,a.name,'seriesLink'):''}${measureText(r.measure)}${evidenceLine({...r,selected:s,evidence:proofFor(r,s)})}${a.note?'<span class="fieldNote">'+esc(a.note)+'</span>':''}</li>`;
  }).join('');
  return `<section class="dbGroup"><div class="groupHeader">
   ${btn('source',esc(s.name),s.id,'text-source')}<small>${esc(statusOf(s))}</small>
   <span>${toolButton(s,true)}${sLink(s,true)}</span></div><ul>${entries}</ul></section>`;
 }).join('')+(left.length?`<section class="dbGroup"><h4>其他变量</h4>${left.map(fieldRow).join('')}</section>`:'');
}
function commonSample(rows){
 const plan=S.study?.plan;
 return plan?sourcing.overlap(rows.map(r=>r.evidence),plan.question+' '+plan.unit):null;
}
// Keep an opened field and its evidence above the sticky follow-up form.
document.addEventListener('toggle',event=>{
 const box=event.target;
 if(!box.open||!box.matches('details.fieldProof,details.longMeasure'))return;
 requestAnimationFrame(()=>{
  if(!box.open||!box.isConnected)return;
  const bottom=document.querySelector('#follow.chatComposer')?.getBoundingClientRect().top||innerHeight;
  const rect=box.getBoundingClientRect(),delta=rect.bottom+16-Math.min(bottom,innerHeight);
  if(delta>0&&rect.top>16)window.scrollBy({top:Math.min(delta,rect.top-16),behavior:'instant'});
 });
},true);
function overlapText(p){
 const scope=p.min_age?p.min_age+' 岁及以上':'全体';
 return 'NHANES '+p.cycle+'–'+p.end+' 年，'+scope+'，'+p.codes.length+' 列同时有效 '+p.valid+'/'+p.total+' 人';
}
function fieldPanel(rows,only=''){
 const p=commonSample(rows);
 const group=rows.length>1&&rows.some(row=>shownSources(row).length);
 return `<section class="fieldPanel" aria-labelledby="fieldHeading">
  <div class="fieldBar"><h3 id="fieldHeading">变量与数据库</h3>${only}
  ${group?'<button type="button" data-act="groupFields" aria-pressed="false" aria-controls="bySource" class="groupFields">'+icon('stack',15)+'按库合并</button>':''}</div>
  ${p?'<details class="fieldProof jointCoverage"><summary><span>'+esc(overlapText(p))+'</span>'+icon('down',14)+'</summary>'+esc(p.codes.join('、')+'。'+p.note)+'</details>':''}
  <div class="measures" id="byField">${rows.map(fieldRow).join('')}</div>
  ${group?'<div id="bySource" hidden>'+groupedSources(rows)+'</div>':''}</section>`;
}
function stepPanel(steps,method='',unit='',limitation='',fallback=''){
 const desktop=matchMedia('(min-width:900px)').matches;
 const header=steps.length>1?'全部 '+steps.length+' 步':'方案详情';
 return `<section class="stepPanel"><details class="walk" ${desktop?'open':''}>
  <summary><span class="stepHeader"><strong>${icon('grid',16)}研究步骤</strong>
   <span><span class="whenClosed">${header}</span><span class="whenOpen">收起</span>${icon('down',14)}</span></span>
   <span class="stepLine firstStep"><span class="stepNo">1</span><span>${esc(steps[0])}</span></span></summary>
  ${steps.slice(1).map((t,i)=>`<div class="stepLine"><span class="stepNo">${i+2}</span><span>${esc(t)}</span></div>`).join('')}
  ${method?`<div class="methodBlock"><h4>分析方法</h4><p class="studyMethod">${esc(method)}</p>
   ${unit?'<p class="scope">'+esc(unit)+'</p>':''}</div>`:''}
  ${limitation?'<p class="constraint">'+esc(limitation)+'</p>':''}
  ${fallback?'<details class="alternate"><summary>替代方案 '+icon('down',14)+'</summary><p>'+esc(fallback)+'</p></details>':''}
  </details></section>`;
}
function studyScreen(r,reportHTML){
 const state=S.study,p=state.plan,verified=r&&!r.empty;
 const tabs=r?`<div class="studyTabs">${btn('studyTab','研究方案','plan',state.tab==='plan'?'here':'')}${btn('studyTab','数据与图表'+(verified?' · '+r.rows.length+' 行':''),'evidence',state.tab==='evidence'?'here':'')}</div>`:'';
 if(r&&state.tab==='evidence')return tabs+reportHTML;
 const net=verified&&r.cityKey?.startsWith('island_')&&r.head.includes('%')&&r.message?
  '<span class="netChange">'+esc(r.message)+'</span>':'';
 const trial=verified?btn('studyTab',`<span><small>${esc(r.owner)} · ${r.rows.length} 行</small><strong>${esc(r.head)}</strong>${net}</span>${icon('right') }`,'evidence','studyFinding'):'';
 return `${tabs}<section class="studyPlan">
  ${state.warning?'<p role="alert" class="warn">'+esc(state.warning)+'</p>':''}
  ${trial}${state.gap?'<p class="warn">'+esc(state.gap)+'</p>':''}
  <div class="planGrid">
   ${stepPanel(p.steps,p.method,p.unit,p.limitation,p.fallback)}
   ${fieldPanel(planFields(),S.only?'<small>仅公开来源</small>':'')}
  </div>
  ${state.offline?btn('viewLocalOnly','单独查看 '+esc(state.offline)+icon('right',14),'','link'):''}
  <div class="actions planActions">${btn('studyDownload',icon('download',16)+'导出方案','','secondary')}${btn('studyHandoff',icon('cube',16)+'交给 Agent','','ghost')}
   ${btn('checkSample',icon('grid',16)+'核对我的表','','ghost')}
   ${btn('studyTemplate',icon('grid',16)+'采集表','','ghost')}</div>
 </section>`;
}

function switchFieldView(button){
 const grouped=button.getAttribute('aria-pressed')!=='true';
 button.setAttribute('aria-pressed',String(grouped));
 button.innerHTML=icon(grouped?'grid':'stack',15)+(grouped?'按变量看':'按库合并');
 $('bySource').hidden=!grouped;$('byField').hidden=grouped;
}
function fieldAvailable(s){
 return s&&!expired(s)&&(!S.only||isPublic(s))&&!S.exclude.has(s.id)&&!(S.guide?.disqualify||[]).includes(s.id);
}
function chooseFieldSource(id,local=false){
 const row=planFields(local?S.guide:null).find(r=>r.key===id);
 if(!row)return;
 const action=local?'useAlt':'changeStudySource';
 const options=list=>list.map(s=>{
  const info=seriesInfo(row,s);
  const active=row.picked&&row.selected===s;
  return `<div class="sourceOption">
   <div>${out(info.url,info.name,'openField')}<small>${esc(statusOf(s))}</small>
    <p>${esc(proofText(proofFor(row,s))||info.note||s.scope||s.subject)}</p><div class="optionLinks">
     ${btn('source','查看详情',s.id,'small')}${info.archive?out(info.archive,'历史档案','small'):''}${toolButton(s,true)}
    </div></div>
   ${btn(action,active?icon('check',15)+'已选':'选用',id+'|'+s.id,active?'chosenOption':'secondary','选用'+info.name)}
  </div>`;
 }).join('');
 const initial=[...new Set([row.selected,...row.choices].filter(fieldAvailable))];
 showDialog(row.name,`<div class="pickField">
 <p>${esc(row.measure)}</p>
 <label class="field-search">${icon('search',18)}<input id="findField" type="search" aria-label="查找数据库" placeholder="${S.only?'搜索公开数据库':'搜库名、缩写或指标'}" maxlength="100" autocomplete="off"></label>
 <div id="sourceOptions"></div>
 <div class="sourceFoot">${btn(action,row.own?icon('check',14)+'自行采集':'自行采集',id+'|','small')}
 ${S.only?'<small>仅公开来源</small>':''}</div></div>`);
 const input=$('findField');
 input.oninput=()=>{
  const query=input.value.trim();
  const list=query?sourceSearch(query,S.only?'public':'').filter(fieldAvailable).slice(0,16):initial;
  $('sourceOptions').innerHTML=options(list)||'<p class="noOptions">'+(query?'没有匹配的库，试试其他名称或缩写。':'没有合适的候选，可搜索其他库或自行采集。')+'</p>';
 };
 input.oninput();
}
function updateField(choice,local){
 const [i,id]=choice.split('|'),s=sourceMap.get(id);
 if(id&&!fieldAvailable(s))return;
 if(local){
  if(!S.guide?.routes.some(row=>row.t.id===i))return;
  S.selection[i]=id||'own';
 }else{
  const v=S.study?.plan.variables[i],list=S.study?.routes[i];
  if(!v||!list)return;
  if(s){
   if(!list.includes(s))list.push(s);
   v.source=s.id;
   if(v.mode==='collect')v.mode='lookup';
   delete v.manual;
  }else{delete v.source;v.mode='collect';v.manual=true}
 }
 const details=document.querySelector('.walk'),grouped=$('byField')?.hidden;
 const open=details?.open;
 $('modal').close();
 renderAnswer();
 if(details&&document.querySelector('.walk'))document.querySelector('.walk').open=open;
 const toggle=document.querySelector('.groupFields');
 if(grouped&&toggle)switchFieldView(toggle);
 const target=grouped&&toggle||[...document.querySelectorAll('#byField .chooseDB')].find(el=>el.dataset.val===i);
 target?.focus({preventScroll:true});
}
