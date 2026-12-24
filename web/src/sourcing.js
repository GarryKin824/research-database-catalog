// Same data and scoring contract as scripts/sourcing.py. A topic is local to one
// variable. Other variables never supply positive matches for this field.
const sourcing=(()=>{
 const rules=DB.routing,lookup=new Map(),tags=new Map();
 const canon=s=>norm(s).replace(/[\s()·、,/_—.-]/g,'');
 const match=(p,text)=>!!p&&new RegExp(p,'i').test(text);
 function eligible(rule,text,scope){
  return (!rule.scope||match(rule.scope,text+' '+scope))&&!match(rule.avoid,text);
 }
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
   for(const [value,base] of [[title,52],[detail,45],[terms,31]]){
    const word=words.find(w=>fieldContains(value,w));
    if(word){
     let points=base+Math.min(12,word.length*2)+(value===word?5:0);
     if(t.id==='meeting'&&!/日期|事件日|会议日|时间|公告日|时刻/.test(title))points=15;
     found.push({points,t});break;
    }
   }
  }
  found.sort((a,b)=>b.points-a.points);
  return distinct(found.filter(r=>r.points>=found[0].points-11).map(r=>r.t)).slice(0,3);
 }
 function primary(v,hits){
  return v.mode==='manual'||match(rules.primary,v.name+' '+v.measure)||(v.mode==='collect'&&!hits.length);
 }
 function schema(v,hits,context,years){
  const text=norm(v.name+' '+v.measure);
  const title=norm(v.name),topics=new Set(hits.map(t=>t.id));
  const options=rules.schemas.filter(f=>f.topics.some(id=>topics.has(id))&&
   eligible(f,text,context)&&match(f.match,text)&&!years.some(y=>y&&(y<(f.start||0)||y>(f.end||9999))));
  // When a definition names several columns, the target column comes first.
  const priority=f=>fieldContains(title,norm(f.code))?0:match(f.match,title)?1:
   fieldContains(text,norm(f.code))?2:3;
  const rank=f=>hits.findIndex(t=>f.topics.includes(t.id));
  const f=options.sort((a,b)=>priority(a)-priority(b)||rank(a)-rank(b))[0];
  if(!f)return null;
  const {source,table,code,note,join,proof}=f;
  return {source,table,code,note,join,proof,status:match(f.proxy,text)?'proxy':'schema',alternatives:true};
 }
 function score(v,hits,context,allowed){
  const text=norm(v.name+' '+v.measure);
  const scores=new Map();
  function add(id,points){
   if(!allowed(sourceMap.get(id))||!eligible(rules.sourceGuards[id]||{},text+' '+context,context))return;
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
 return {topics,primary,schema,score,resolve,eligible,names,leads,distinct};
})();
