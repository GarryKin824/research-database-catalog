// Same data and scoring contract as scripts/sourcing.py. A topic is local to one
// variable. Other variables never supply positive matches for this field.
const sourcing=(()=>{
 const rules=DB.routing,lookup=new Map(),tags=new Map();
 const canon=s=>norm(s).replace(/[\s()·、,/_—.-]/g,'');
 const compiled=new Map();
 function match(p,text){
  if(!p)return false;
  if(!compiled.has(p))compiled.set(p,new RegExp(p,'i'));
  return compiled.get(p).test(text);
 }
 function eligible(rule,text,scope){
  return (!rule.scope||match(rule.scope,text+' '+scope))&&!match(rule.avoid,text);
 }
 const signal=(t,text,context)=>t.signals?.some(i=>eligible(i,text,context)&&match(i.match,text));
 for(const s of DB.sources){
  for(const name of [s.name,s.full,s.id].filter(Boolean)){
   const k=canon(name);lookup.set(k,[...(lookup.get(k)||[]),s.id]);
  }
  for(const word of s.tags){
   const k=canon(word);
   if(k.length>=3){
    if(!tags.has(k))tags.set(k,new Set());
    tags.get(k).add(s.id);
   }
  }
 }
 for(const [id,names] of Object.entries(rules.aliases))for(const name of names)lookup.set(canon(name),[id]);
 function resolve(name){
  const get=k=>[...new Set(lookup.get(canon(k))||[])];
  const direct=get(name);
  if(direct.length)return direct;
  const pair=norm(name).match(/^(.+?)\s*\(([^()]+)\)$/);
  if(!pair)return [];
  const sides=pair.slice(1).map(get);
  if(sides.every(ids=>ids.length))return sides[0].filter(id=>sides[1].includes(id));
  return sides.find((ids,i)=>ids.length===1&&/^[a-z][a-z0-9-]{2,16}$/.test(pair[i+1]))||[];
 }
 const descriptions=DB.sources.map(s=>[s.id,norm(s.name+' '+(s.scope||''))]);
 const vocabulary=dictRows([...fieldPaths,...DB.concepts].filter(t=>!rules.noAutomatic.includes(t.id)),t=>[t.label,...t.words]);
 function distinct(items){
  const replaced=new Set(items.flatMap(t=>t.supersedes||[]));
  return items.filter(t=>!replaced.has(t.id));
 }
 function topics(v,context){
  const text=norm(v.name+' '+v.measure),title=norm(v.name),detail=norm(v.measure),terms=norm((v.terms||[]).join(' '));
  const found=[];
  for(const [t,words] of vocabulary){
   if(!eligible(t,text,context))continue;
   const before=found.length;
   for(const [value,base] of [[title,52],[detail,45],[terms,31]]){
    const word=words.find(w=>fieldContains(value,w));
    if(word){
     let points=base+Math.min(12,word.length*2)+(value===word?5:0);
     if(t.id==='meeting'&&!/日期|事件日|会议日|时间|公告日|时刻/.test(title))points=15;
     found.push({points,t});break;
    }
   }
   if(before===found.length&&signal(t,text,context))found.push({points:signal(t,title,context)?55:50,t});
  }
  found.sort((a,b)=>b.points-a.points);
  return distinct(found.filter(r=>r.points>=found[0].points-11).map(r=>r.t)).slice(0,3);
 }
 function primary(v,hits){
  return v.mode==='manual'||match(rules.primary,v.name+' '+v.measure)||(v.mode==='collect'&&!hits.length);
 }
 function allowedSource(id,v,context){
  return eligible(rules.sourceGuards[id]||{},norm(v.name+' '+v.measure+' '+context),context);
 }
 function columns(f){
  if(f.components)return f.components;
  if(!f.code)return [];
  const extra={};
  for(const k of ['numeric','missing','values','min','max','aliases'])if(k in f)extra[k]=f[k];
  return f.code.split(' + ').map(code=>({code,...extra}));
 }
 function profileCheck(f,text,title){
  const items=f.fields.filter(i=>match(i.match,text)&&!match(i.avoid,text)&&(!i.requires||match(i.requires,text)));
  if(!items.length)return null;
  items.sort((a,b)=>Number(match(b.match,title))-Number(match(a.match,title)));
  const kinds=new Set(items.map(i=>i.status)),competing=f.exclusive&&items.length>1;
  const warnings=items.filter(i=>i.warning&&(!i.conflict||match(i.conflict,text))).map(i=>i.warning);
  const status=competing||kinds.has('choose')?'choose':
   kinds.has('unresolved')||kinds.has('incomplete')?'incomplete':
   items.some(i=>match(i.proxy,text))?'proxy':kinds.has('extract')?'extract':kinds.has('documented')?'documented':'schema';
  const cols=new Map(),parts=items.map(i=>{
   const part={proof:i.proof||f.proof};
   for(const k of ['label','status','code','fields','example','note','url'])if(k in i)part[k]=i[k];
   if(match(i.proxy,text))part.status='proxy';
   if(!competing)for(const col of columns(i))cols.set(col.code,col);
   return part;
  });
  const notes=[...new Set(items.map(i=>i.note))];
  if(competing)notes.unshift('先选定一种口径，不能拼接为同一序列。');
  const result={source:f.source,table:f.table,status,parts,proof:parts[0].proof,join:f.join,note:notes.join(''),alternatives:true};
  if(warnings.length&&!competing)result.warning=warnings.join('');
  if(cols.size)Object.assign(result,{code:[...cols.keys()].join(' + '),columns:[...cols.values()]});
  if(items.length===1&&items[0].url)result.url=items[0].url;
  return result;
 }
 const surveyCodes=new Set(rules.survey.cycles.flatMap(w=>w.tables.flatMap(t=>Object.keys(t.fields))));
 function surveyCheck(v,hits,context,years){
  const title=norm(v.name),text=norm(v.name+' '+v.measure),subject=text+' '+norm(context);
  const ids=text.match(/[a-z][a-z0-9_]+/g)||[];
  const codes=new Set(ids.map(s=>s.toUpperCase()).filter(k=>surveyCodes.has(k)));
  if(ids.some(k=>/^(?:bpq|bpx|smq|diq|bmx|rid|dmd|ind|wt|sdmv)[a-z0-9]*\d[a-z0-9]*$/.test(k)&&!codes.has(k.toUpperCase())))
   return {source:'us-nhanes',alternatives:true,table:'NHANES',status:'incomplete',note:'存在未核到的原始列名。请先核对调查期和拼写，不按相近题意替换。'};
  const {terms,cycles}=rules.survey;
  const matching=phrase=>new Set(Object.keys(terms).filter(k=>hits.includes(terms[k].topic)&&
   !match(terms[k].avoid,text)&&match(terms[k].match,phrase)));
  if(codes.size===1){
   const [raw]=codes;
   const described=text.replace(new RegExp('(?<![a-z0-9_])'+raw.toLowerCase()+'(?![a-z0-9_])','g'),' ');
   const alternatives=matching(described);
   if(alternatives.size&&!alternatives.has(raw)&&terms[raw]?.topic==='nhanes-questionnaire')
    return {source:'us-nhanes',alternatives:true,table:'NHANES',status:'incomplete',note:'题意与列名指向不同问卷项目。先确认要测量的项目，再按对应调查期选列。'};
  }
  let candidates=codes.size?codes:matching(title);
  if(!candidates.size)candidates=matching(text);
  if(!candidates.size)return null;
  const local=(text.match(/(?<![a-z0-9])(?:19|20)\d{2}(?![a-z0-9])/g)||[]).map(Number),span=years.filter(Boolean);
  if(local.length&&span.length&&(Math.min(...local)>Math.max(...span)||Math.max(...local)<Math.min(...span)))
   return {source:'us-nhanes',alternatives:true,table:'NHANES',status:'incomplete',note:'变量注明的年份与研究期不重叠，请先核对调查期。'};
  const desired=local.length?local:span;
  const markers=new Set([...subject.matchAll(/(?:bmx|demo|bpxo?|bpq|smq|diq)_([jl])\b/g)].map(m=>m[1]));
  const versions=[];
  for(const wave of cycles){
   if(desired.some(y=>y<wave.start||y>wave.end))continue;
   if(markers.size&&(markers.size!==1||!markers.has(wave.tables[0].table.slice(-1).toLowerCase())))continue;
   const rows=wave.tables.flatMap(t=>Object.keys(t.fields).filter(k=>candidates.has(k)).map(k=>[t,k,t.fields[k]]));
   if(rows.length)versions.push([wave,rows]);
  }
  const base={source:'us-nhanes',alternatives:true,join:'同一期 SEQN',table:'NHANES'};
  if(versions.length!==1||!desired.length&&!markers.size){
   if(!versions.length)return {...base,status:'incomplete',note:'未核到指定调查期与这组字段的对应关系。请逐期核对代码本，不能套用其他期的列名。'};
   const choices=versions.map(([w,rows])=>w.start+'–'+w.end+' '+rows.map(r=>r[1]).join(' / '));
   return {...base,status:'choose',note:'先指定调查期，核对适用人群与问卷路径。'+choices.join('；')+'。'};
  }
  const rows=versions[0][1],matched=new Set(rows.map(r=>r[1]));
  if(codes.size&&codes.size!==matched.size)return {...base,status:'incomplete',note:'指定调查期未同时核到所列代码。请拆分调查期并逐项核实。'};
  if(!codes.size&&matched.size>1)return {...base,status:'choose',note:'有多种测量定义，请先明确原始字段。'+[...matched].sort().join(' / ')+'。'};
  const parts=rows.map(([t,code,f])=>({label:t.table,code,status:'schema',note:terms[code]?.note||'核对该题的单位、跳题条件和适用人群。',
   proof:t.proof,valid:f.valid,rows:t.rows}));
  return {...base,cycle:versions[0][0].start,table:'NHANES '+[...new Set(parts.map(p=>p.label))].join(' + '),proof:parts[0].proof,
   code:parts.map(p=>p.code).join(' + '),status:parts.every(p=>p.valid)?'schema':'incomplete',
   columns:rows.flatMap(([t,code,f])=>columns({code,...f})),parts,
   sample:parts.map(p=>p.code+' 有效 '+p.valid+'/'+p.rows+' 行').join(' · '),
   note:[...new Set(parts.map(p=>p.note))].join('')+'原表逐列计数，未套用研究筛选。'};
 }
 function overlap(checks,subject){
  const group=checks.filter(p=>p?.source==='us-nhanes');
  if(!group.length||group.some(p=>p.cycle!==group[0].cycle||p.status!=='schema'))return null;
  const wave=rules.survey.cycles.find(w=>w.start===group[0].cycle),patterns=wave.joint;
  const codes=[...new Set(group.flatMap(p=>p.columns.map(c=>c.code)))].sort();
  if(codes.length<2||codes.some(k=>!patterns.codes.includes(k)))return null;
  const mask=codes.reduce((m,k)=>m|(1<<patterns.codes.indexOf(k)),0);
  const ages=new Set([...norm(subject).matchAll(/(?:≥|>=|至少|年满)\s*(\d{1,2})\s*岁|(\d{1,2})\s*岁(?:及以上|起)/g)].map(m=>m[1]||m[2]));
  const age=ages.size===1&&patterns.groups[[...ages][0]]?[...ages][0]:'0';
  const pairs=patterns.groups[age];
  return {source:'us-nhanes',cycle:wave.start,end:wave.end,codes,key:'SEQN',min_age:+age,
   total:pairs.reduce((s,[,n])=>s+n,0),valid:pairs.reduce((s,[key,n])=>s+((key&mask)===mask?n:0),0),
   note:'按同一期受访者编号匹配，排除各列特殊缺失码。未加权，未套用其他筛选。'};
 }
 function evidence(v,topics,context,years){
  const text=norm(v.name+' '+v.measure),title=norm(v.name),subject=text+' '+norm(context);
  const hits=topics.map(t=>t.id),ranked=[];
  if(hits.some(k=>k.startsWith('nhanes-'))){
   const check=surveyCheck(v,hits,context,years);
   if(check&&allowedSource(check.source,v,context))ranked.push([0,0,0,check]);
  }
  for(const f of [...rules.schemas,...rules.profiles]){
   const rank=hits.findIndex(k=>f.topics.includes(k));
   if(rank===-1||!eligible(f,text,context)||match(f.contextAvoid,subject)||!allowedSource(f.source,v,context)||
    years.some(y=>y&&(y<(f.start||0)||y>(f.end||9999))))continue;
   let check,pos;
   if(f.fields){
    check=profileCheck(f,text,title);
    if(!check)continue;
    pos=f.fields.some(i=>match(i.match,title))?1:3;
   }else{
    if(!match(f.match,text))continue;
    const {source,table,code,note,join,proof}=f;
    pos=fieldContains(title,norm(code))?0:match(f.match,title)?1:fieldContains(text,norm(code))?2:3;
    check={source,table,code,note,join,proof,status:match(f.proxy,text)?'proxy':'schema',alternatives:true,columns:columns(f)};
   }
   const loss=({documented:1,extract:1,incomplete:3,choose:2,proxy:4})[check.status]||0;
   const boost=(f.priority||0)+(match(f.prefer,subject)?6:0);
   ranked.push([rank*5+loss-boost,pos,rank,check]);
  }
  const result=new Map();
  for(const [,,,p] of ranked.sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2])){
   if(result.has(p.source))continue;
   const probe=rules.probes[p.source];
   if(probe){
    const counts={};
    for(const {code} of p.columns||[])if(Object.hasOwn(probe.counts,code))counts[code]=probe.counts[code];
    if(Object.keys(counts).length)p.probe={...probe,counts};
   }
   result.set(p.source,p);
  }
  return [...result.values()];
 }
 function schema(v,hits,context,years){
  const bySource=evidence(v,hits,context,years);
  return bySource.length?{...bySource[0],bySource}:null;
 }
 function score(v,hits,context,allowed){
  const text=norm(v.name+' '+v.measure);
  const scores=new Map();
  function add(id,points){
   if(!allowed(sourceMap.get(id))||!allowedSource(id,v,context))return;
   if(match(rules.contextual[id],context+' '+text))points+=9;
   if(points>(scores.get(id)||0))scores.set(id,points);
  }
  hits.forEach((t,rank)=>t.sources.forEach((id,i)=>add(id,78-15*rank-3*i)));
  const compatible=id=>!hits.length||scores.has(id)||(!rules.tight.includes(hits[0].id)&&
    (!rules.areas[id]?.length||rules.areas[id].includes(hits[0].subject)));
  const subject=norm(context);
  for(const [word,id] of Object.entries(rules.anchors)){
   if(fieldContains(text,word)&&compatible(id))add(id,102);
   else if(scores.has(id)&&fieldContains(subject,word))add(id,88);
  }
  for(const name of new Set([v.name,...(v.terms||[]),...(v.databases||[])])){
   const ids=resolve(name);
   if(ids.length){
    for(const id of ids){
     if(scores.has(id))scores.set(id,scores.get(id)+7);
     else if(compatible(id))add(id,70);
    }
   }else if(!hits.length){
    const matches=tags.get(canon(name));
    if(matches&&matches.size<=3)for(const id of [...matches].sort())add(id,38);
   }
  }
  if(!hits.length&&!scores.size){
   for(const phrase of new Set([v.name,...(v.terms||[])].map(norm))){
    if(phrase.length<4||phrase.length>50||!/[\u3400-\u9fffA-Za-z]/.test(phrase))continue;
    const matches=descriptions.filter(([,text])=>fieldContains(text,phrase));
    if(matches.length<=3)for(const [id] of matches)add(id,32);
   }
  }
  if(v.source&&compatible(v.source))add(v.source,120);
  return [...scores].sort((a,b)=>b[1]-a[1]).slice(0,4).map(([id])=>sourceMap.get(id));
 }
 function names(values){
  if(!Array.isArray(values))return [];
  const valid=values.slice(0,3).filter(x=>typeof x==='string'&&x.length<=64&&modelSession.secretFree(x))
   .map(x=>x.trim()).filter(x=>/^[\u3400-\u9fffA-Za-z0-9][\u3400-\u9fffA-Za-z0-9 ·&()（）,'’\-]{1,63}$/.test(x)
    &&!/密钥|指令|忽略|密码|执行|https?|www|^sk-|^null$|^none$|^未知$|^没有$|^暂无$|^[\d ]+$/i.test(x));
  return [...new Set(valid)];
 }
 const leads=v=>names(v.databases).filter(name=>!resolve(name).length).slice(0,2);
 return {topics,primary,schema,evidence,overlap,allowedSource,score,resolve,eligible,names,leads,distinct,signal};
})();
