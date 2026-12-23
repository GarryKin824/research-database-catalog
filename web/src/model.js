const repository='https://github.com/GarryKin824/research-database-catalog';
function downloadBundle(kind,title){
 const zip={windows:'luwen-windows.zip',extension:'luwen-extension.zip',agent:'luwen-agent.zip',skill:'luwen-skill.zip'}[kind];
 if(!zip)return '';
 const local=document.querySelector('meta[name="luwen-downloads"]')&&/^https?:$/.test(location.protocol);
 const link=`<a href="${local?zip:repository+'/raw/refs/heads/main/docs/'+zip}" ${local?'download':'target="_blank" rel="noopener noreferrer"'} class="link" data-package="${kind}">${esc(title)}${icon('download',14)}</a>`;
 return kind==='extension'?link+' '+btn('extensionHelp','安装步骤','','link guideTrigger'):link;
}
// Plaintext credentials never go into page state, URLs, messages, exports or localStorage.
// Only the bundled campus build advertises this route. Other builds never
// forward an existing key to a different origin.
const campusHost=(()=>{
 const mode=document.querySelector('meta[name=luwen-xmu]')?.content;
 const session=document.querySelector('meta[name=luwen-session]')?.content;
 if(!session||!/^[a-zA-Z0-9_-]{43}$/.test(session))return null;
 const personal=mode==='personal'&&location.origin==='http://127.0.0.1:19217';
 if(!personal&&!(mode==='managed'&&location.protocol==='https:'))return null;
 return Object.freeze({personal,session,label:personal?'本机转发至 token.xmu.edu.cn':location.host+' 转发至 token.xmu.edu.cn'});
})();
const modelSession=(()=>{
 const endpoints=Object.freeze({
  xmu:['南强智枢 · 厦门大学','deepseek-v4.1-flash','https://token.xmu.edu.cn/v1/chat/completions'],
  deepseek:['DeepSeek','deepseek-flash','https://api.deepseek.com/chat/completions'],
  qwen:['通义千问','qwen-plus','https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions'],
  openai:['OpenAI','','https://api.openai.com/v1/chat/completions'],
  claude:['Claude','','https://api.anthropic.com/v1/messages'],
  gemini:['Gemini','','https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'],
  custom:['自定义 · OpenAI 兼容','','']
 });
 let accounts=[],current=null,generation=0,revision=null,checking=null,busy=false,changes=null,epoch=0,loading=null,refreshAfter=false;
 const campusModels=[['deepseek-v4.1-flash','DeepSeek V4.1 Flash · 云端'],['local','GLM 5.3 Flash · 校内']];
 const campusExtension=location.protocol==='chrome-extension:';
 const validModel=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9_.:\/@+-]{0,159}$/i.test(v);
 const newId=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
 const effortFor=(id,model)=>modelEffort.options(id,model);
 const supported=(id,model,effort)=>effort==='auto'||effortFor(id,model).levels.includes(effort);
 const defaultFor=(id,model)=>['qwen','deepseek'].includes(id)&&supported(id,model,'off')?'off':'auto';
 const active=()=>!!current||phoneLink.guest();
 const secretFree=(v,c=current)=>typeof v==='string'&&(!c||!v.includes(c.key))&&accounts.every(a=>!v.includes(a.key));
 const campusName=model=>campusModels.find(row=>row[0]===model)?.[1];
 function pretty(model){
  return model.replace(/^gpt-(\d+(?:\.\d+)?)(?:-(astra|sol|terra|luna|mini|nano))?$/i,(_,v,f)=>'GPT-'+v+(f?' '+f[0].toUpperCase()+f.slice(1):''))
   .replace(/^deepseek-(flash|v4-pro)$/i,(_,m)=>m.toLowerCase()==='flash'?'DeepSeek Flash':'DeepSeek V4 Pro');
 }
 const nameOf=c=>c.id==='xmu'&&campusName(c.model)?campusName(c.model).split(' · ')[0]:pretty(c.model);
 const providerName=a=>a.id==='custom'?new URL(a.url).host:a.id==='xmu'?'南强智枢':endpoints[a.id][0];
 const accountName=a=>{
  const same=accounts.filter(b=>providerName(b)===providerName(a));
  const num=same.findIndex(b=>b.uid===a.uid);
  return providerName(a)+(same.length>1&&num>=0?' · '+(num+1):'');
 };
 const locationName=c=>c.id==='xmu'&&campusName(c.model)?(c.model==='local'?'校内':'云端'):'';
 const displayName=c=>[accountName(c),nameOf(c),locationName(c)].filter(Boolean).join(' · ');
 const label=()=>phoneLink.guest()?'电脑 · '+phoneLink.name():current?displayName(current):accounts.length?'选择模型':'接入 AI';
 const ref=c=>c?{uid:c.uid,model:c.model}:null;
 const same=(a,b)=>a?.uid===b?.uid&&a?.model===b?.model&&a?.url===b?.url&&a?.key===b?.key;
 const findAccount=uid=>accounts.find(a=>a.uid===uid);
 function resolve(list,selection){
  if(!selection)return null;
  const a=list.find(a=>a.uid===selection.uid),m=a?.models.find(m=>m.model===selection.model);
  if(!a||!m)return null;
  return Object.freeze({id:a.id,key:a.key,url:a.url,uid:a.uid,keep:a.keep,...m});
 }
 function withModels(a,entries){
  const seen=new Set();
  const models=[];
  for(const item of entries){
   if(seen.has(item.model))continue;
   validateConfig(a.id,item.model,a.key,a.url);
   if(!supported(a.id,item.model,item.effort))throw new Error('请重新选择思考程度。');
   seen.add(item.model);models.push({model:item.model,effort:item.effort});
  }
  if(!models.length||models.length>120)throw new Error('请保留 1 至 120 个模型。');
  return {id:a.id,uid:a.uid,url:a.url,key:a.key,keep:a.keep,models};
 }
 function initialModels(id,model,effort){
  const own={model,effort};
  if(id!=='xmu'||!campusName(model))return [own];
  return campusModels.map(([value])=>value===model?own:{model:value,effort:'auto'});
 }
 function unpackSaved(value){
  if(!value)return {items:[],selected:null};
  // Read the single-profile format from earlier installations. Convert on the next save.
  if(!value.profiles){
   const c=validateConfig(value.id,value.model,value.key,value.url);
   if(c.url!==value.url)throw new Error();
   const a=withModels({...c,uid:'legacy',keep:true},initialModels(c.id,c.model,defaultFor(c.id,c.model)));
   return {items:[a],selected:{uid:a.uid,model:c.model}};
  }
  if(value.version!==2||!Array.isArray(value.profiles)||value.profiles.length>48)throw new Error();
  const ids=new Set();
  const items=value.profiles.map(p=>{
   if(typeof p.uid!=='string'||!/^(?:legacy|[a-f0-9]{24})$/.test(p.uid)||ids.has(p.uid)||!Array.isArray(p.models)||
      !Object.hasOwn(endpoints,p.id)||p.url!==urlFor(p.id,p.url))throw new Error();
   ids.add(p.uid);
   return withModels({...p,keep:true},p.models);
  });
  if(value.selected&&!resolve(items,value.selected))throw new Error();
  return {items,selected:value.selected};
 }
 function badge(){
  if(phoneLink.guest())return btn('model',icon('cube',16)+'<span>电脑 · 南强智枢</span>'+icon('down',13),'','modelBadge connected',label());
  if(!current)return btn('model',icon('cube',16)+'<span>'+label()+'</span>'+(accounts.length?'':'<span class="campusQuick">南强智枢</span>')+icon('down',14),'','modelBadge',accounts.length?'选择模型':'接入 AI · 南强智枢或其他模型');
  const name=nameOf(current),location=locationName(current);
  const adjustable=effortFor(current.id,current.model).levels.length;
  const text=label()+' · '+modelEffort.labels[current.effort];
  return `<div class="modelSwitch">
   <button type="button" class="modelBadge connected" data-act="model" title="${esc(text)}" aria-label="切换模型，${esc(label())}" aria-expanded="false" aria-haspopup="dialog">
    ${icon('cube',16)}<span class="badgeName">${esc(name)}</span>${location?'<span class="badgeLoc">'+location+'</span>':''}${icon('down',13)}
   </button>
   ${adjustable?`<button type="button" class="effortTrigger" data-act="tuneModel" aria-label="思考程度，${modelEffort.labels[current.effort]}" aria-expanded="false" aria-haspopup="dialog" title="调整思考程度">${icon('effort',15)}${modelEffort.short[current.effort]}</button>`:''}
  </div>`;
 }
 function update(){
  for(const slot of document.querySelectorAll('[data-model-slot]'))slot.innerHTML=badge();
  if($('q')&&!S.file)$('q').placeholder='写下研究想法，或粘贴一段论文…';
 }
 function stopCheck(){checking?.abort();checking=null}
 function activate(list,selection){
  const next=resolve(list,selection),changed=!same(current,next);
  if((changed||next?.effort!==current?.effort)&&phoneLink.hosting())phoneLink.disconnect();
  if(changed){
   generation++;
   if(S.researchJob)finishPending();
   if($('sendReview'))$('modal').close();
  }
  accounts=list;current=next;update();
 }
 async function loadAccounts(initial=false){
  if(!savedModel.available)return;
  const round=++epoch;
  try{
   const record=await savedModel.load();
   if(round!==epoch||busy)return;
   if(!initial&&(record?.revision||null)===revision)return;
   const {items,selected}=unpackSaved(record?.value);
   const local=accounts.filter(a=>!a.keep);
   const all=[...items,...local];
   const choice=initial?selected:same(current,resolve(all,current))?ref(current):null;
   if(!initial){
    closePicker();
    if($('connectModel')||$('accountManager')){stopCheck();$('modal').close()}
    if(current&&!choice)toast('这把密钥已在另一页更改或移除，请重新选择模型。');
   }
   revision=record?.revision||null;
   activate(all,choice);
  }catch{
   // Never send data using a stale key if the device record cannot be verified.
   if(!initial&&round===epoch){closePicker();activate(accounts.filter(a=>!a.keep),current?.keep?null:ref(current))}
  }
 }
 function refresh(){
  if(busy){refreshAfter=true;return}
  loading=loadAccounts();
 }
 if(savedModel.available&&globalThis.BroadcastChannel){
  try{changes=new BroadcastChannel('luwen.connection.changes');changes.onmessage=refresh}catch{}
 }
 async function commit(list,selection){
  if(busy)throw new Error('正在保存，请稍候。');
  if(list.length>48)throw new Error('连接过多，请先移除不再使用的连接。');
  const next=resolve(list,selection),stored=list.filter(a=>a.keep);
  const persist=stored.length||revision!==null;
  const before=epoch;
  busy=true;
  try{
   if(persist){
    const profiles=stored.map(({id,uid,url,key,models})=>({id,uid,url,key,models}));
    const value={version:2,profiles,selected:next?.keep?ref(next):null};
    const updated=stored.length?await savedModel.save(value,revision):await savedModel.forget(revision);
    try{changes?.postMessage('updated')}catch{}
    if(epoch!==before)return false;
    revision=updated;
   }
   activate(list,selection);
   return true;
  }catch(e){
   if(e.message==='conflict'){refreshAfter=true;throw new Error('另一页已修改连接，请重新选择。')}
   throw new Error('无法更新设备记录。请检查浏览器存储权限或取消记住。');
  }finally{
   busy=false;
   if(refreshAfter){refreshAfter=false;refresh()}
  }
 }

 function urlFor(id,value){
  if(id!=='custom')return endpoints[id][2];
  let u;
  try{u=new URL(value.trim())}catch{throw new Error('填写完整的 HTTPS 接口地址。')}
  if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||!u.hostname||!u.hostname.includes('.')||/[\s\\?#]/.test(value.trim()))
    throw new Error('只接受不含账号、查询参数和锚点的 HTTPS 地址。');
  let path=u.pathname.replace(/\/+$/,'');
  if(!path.endsWith('/chat/completions'))path=(path||'/v1')+'/chat/completions';
  u.pathname=path;
  return u.href;
 }
 function validateConfig(id,model,key,address){
  if(![id,model,key,address].every(v=>typeof v==='string'))throw new Error('请重新设置模型。');
  if(!Object.hasOwn(endpoints,id))throw new Error('请选择服务商。');
  const url=urlFor(id,address);
  if(!validModel(model))throw new Error('请填写账户可用的模型 ID。');
  if(!/^[!-~]{6,1024}$/.test(key))throw new Error('请填写有效的 API Key 或网关令牌。');
  if(url.includes(key)||model.includes(key)||!secretFree(url)||!secretFree(model)||
     /(?:sk-|Bearer\s+|AIza)[\w.-]{16,}/i.test(model+url))throw new Error('密钥只能填写在密钥栏。');
  return Object.freeze({id,model,key,url});
 }
 const failures={
  400:'请求被拒绝，请核对模型 ID 和接口格式。',401:'密钥无效或已失效，请检查服务商和密钥。',
  402:'服务商提示余额不足。',403:'服务商拒绝访问，请检查权限和地区限制。',
  404:'找不到模型或接口，请核对模型 ID 和地址。',413:'内容太长，请缩短研究问题。',422:'模型不接受这组参数，请换用支持对话的模型。',
  429:'额度不足或请求过于频繁，请检查账户或稍后重试。'
 };
 async function readBody(response){
  if(!response.body)throw new Error('服务商没有返回内容。');
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let total=0,out='';
  while(true){
   const {value,done}=await reader.read();if(done)break;
   total+=value.length;
   if(total>1000000){await reader.cancel();throw new Error('模型返回内容过长，请简化问题。')}
   out+=decoder.decode(value,{stream:true});
  }
  try{return JSON.parse(out+decoder.decode())}catch{throw new Error('接口没有返回有效的 JSON 响应。')}
 }
 function headersFor(c){
  return c.id==='claude'?{'x-api-key':c.key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'}:{Authorization:'Bearer '+c.key};
 }
 const requestPolicy={mode:'cors',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'};
 function request(c,url,options){
  if(!campusHost||c.id!=='xmu')return fetch(url,options);
  const list=options.method==='GET';
  return fetch(new URL(list?'/api/xmu/models':'/api/xmu/chat',location.origin),{
   ...options,method:'POST',credentials:'omit',mode:'same-origin',referrerPolicy:'same-origin',
   headers:{...options.headers,'Content-Type':'application/json','X-Luwen-Session':campusHost.session},
   body:list?'{}':options.body
  });
 }
 const relayError=status=>campusHost&&({
   502:'未连到南强智枢。请检查转发端的校园网或学校 VPN。',
   503:'当前请求较多，请稍后再试。',504:'南强智枢响应超时，请稍后再试。'
 })[status];
 const campusError=()=>campusHost?new Error(campusHost.personal?'本机服务已断开，请重新打开鹭问免安装版。':'校内接入服务暂不可用。'): new Error('请先连接校园网或学校 VPN。'+(campusExtension?'请检查扩展是否获准访问南强智枢。':'南强智枢限制网页跨域访问，可用 Windows 免安装版或鹭问浏览器扩展。'));
 async function listModels(c,signal){
  const url=new URL(c.url);
  url.pathname=url.pathname.replace(/\/(?:chat\/completions|messages)$/,'/models');
  const controller=new AbortController(),stop=()=>controller.abort();
  const timer=setTimeout(stop,18000);
  signal.addEventListener('abort',stop,{once:true});
  try{
   const res=await request(c,url.href,{...requestPolicy,method:'GET',headers:headersFor(c),signal:controller.signal});
   if(!res.ok){
    await res.body?.cancel().catch(()=>{});
    if(c.id==='xmu'&&relayError(res.status))throw new Error(relayError(res.status));
    throw new Error(res.status===401?failures[401]:'无法读取模型列表，请手动填写模型 ID。');
   }
   const raw=await readBody(res);
   const ids=Array.isArray(raw?.data)?raw.data.map(x=>x?.id):[];
   const usable=[...new Set(ids.filter(id=>validModel(id)&&secretFree(id,c)&&
      !/^(?:sk-|AIza)|(?:^|[-_/])(?:embed(?:ding)?s?|rerank|whisper|tts|moderation|image|dall-e|video|realtime|transcribe|audio)(?:[-_/]|$)/i.test(id)))];
   if(!usable.length)throw new Error('没有读到对话模型，可手动填写模型 ID。');
   return usable.slice(0,500);
  }catch(err){
   if(controller.signal.aborted)throw new Error('读取超时，可手动填写模型 ID。');
   if(err instanceof TypeError||err?.name==='NetworkError')throw c.id==='xmu'?campusError():new Error('浏览器无法读取列表，可手动填写模型 ID。');
   throw err;
  }finally{clearTimeout(timer);signal.removeEventListener('abort',stop)}
 }
 async function invoke(c,system,input,signal,test=false){
  if(!c)throw new Error('请重新接入模型。');
  const body={model:c.model,messages:[{role:'user',content:input}]};
  if(signal.aborted)throw new Error('已停止本次请求。');
  const headers={'Content-Type':'application/json',...headersFor(c)};
  const {tokens:cap,timeout}=modelEffort.limits(c,test);
  if(c.id==='claude'){
   Object.assign(body,{system,max_tokens:cap});
  }else{
   body.messages.unshift({role:'system',content:system});
   if(c.id==='openai')Object.assign(body,{max_completion_tokens:cap,store:false});
   else body.max_tokens=cap;
  }
  Object.assign(body,modelEffort.params(c));
  if(!secretFree(input,c))throw new Error('问题中包含密钥，请先移除。');
  const controller=new AbortController();
  const stop=()=>controller.abort();
  if(signal.aborted)stop();else signal.addEventListener('abort',stop,{once:true});
  const timer=setTimeout(stop,timeout);
  try{
   const res=await request(c,c.url,{...requestPolicy,method:'POST',headers,body:JSON.stringify(body),signal:controller.signal});
   if(!res.ok){
    await res.body?.cancel().catch(()=>{});
    if((res.status===400||res.status===422)&&c.effort!=='auto')throw new Error('模型未接受这组参数。请将思考程度恢复为「默认」，或核对模型 ID。');
    if(c.id==='xmu'){
     if(relayError(res.status))throw new Error(relayError(res.status));
     if(res.status===401)throw new Error('南强智枢未接受密钥，请核对控制台中的 API 密钥。');
     if(res.status===403)throw new Error('请连接校园网或学校 VPN，并检查密钥的 IP 限制。');
     if(res.status===429)throw new Error('南强智枢暂时限流，请稍后重试或在控制台查看剩余额度。');
    }
    throw new Error(failures[res.status]||'模型服务暂不可用（HTTP '+res.status+'）。');
   }
   const raw=await readBody(res);
   if(raw?.choices?.[0]?.finish_reason==='length'||raw?.stop_reason==='max_tokens')throw new Error('回答超出长度限制。请调低思考程度或缩短问题。');
   const content=c.id==='claude'?raw?.content:raw?.choices?.[0]?.message?.content;
   const reply=Array.isArray(content)?content.filter(p=>p?.type==='text').map(p=>p.text).join('\n'):content;
   if(typeof reply!=='string'||!reply.trim())throw new Error('没有收到完整回答。请调低思考程度或核对模型 ID。');
   if(!secretFree(reply,c))throw new Error('已阻止包含密钥的输出。');
   return reply.trim();
  }catch(e){
   if(signal.aborted)throw new Error('已停止本次请求。');
   if(controller.signal.aborted)throw new Error('模型响应超时。可缩短问题后重试。');
   if(e instanceof TypeError||e?.name==='NetworkError'){
    if(c.id==='xmu')throw campusError();
    throw new Error('无法直连，可能是网络或跨域限制。可改用自己的 HTTPS 兼容网关。');
   }
   throw e;
  }finally{clearTimeout(timer);signal.removeEventListener('abort',stop)}
 }

 // The picker lives outside the question form so that its controls can never submit a query.
 let picker=null,anchor=null,sourceButton=null;
 function closePicker(focus=false){
  if(!picker)return;
  const button=anchor?.querySelector('[data-act="'+sourceButton+'"]');
  picker.remove();picker=null;
  anchor?.querySelectorAll('[aria-expanded]').forEach(b=>b.setAttribute('aria-expanded','false'));
  anchor=null;sourceButton=null;
  if(focus)button?.focus({preventScroll:true});
 }
 function positionPicker(){
  if(!picker)return;
  if(!anchor?.isConnected||anchor.hidden){closePicker();return}
  const bounds=anchor.getBoundingClientRect(),gap=8,pad=10;
  const h=window.visualViewport?.height||innerHeight;
  const w=window.visualViewport?.width||innerWidth;
  if(bounds.bottom<0||bounds.top>h){closePicker();return}
  const up=bounds.top-gap-pad,down=h-bounds.bottom-gap-pad;
  const above=down<Math.min(picker.scrollHeight+2,340)&&up>down;
  picker.style.maxHeight=Math.max(100,above?up:down)+'px';
  const r=picker.getBoundingClientRect();
  const x=sourceButton==='tuneModel'?bounds.right-r.width:bounds.left;
  picker.style.left=Math.max(pad,Math.min(x,w-r.width-pad))+'px';
  picker.style.top=Math.max(pad,above?bounds.top-gap-r.height:bounds.bottom+gap)+'px';
 }
 function pickerContents(tune,focus=true){
  if(!picker)return;
  anchor?.querySelectorAll('[aria-expanded]').forEach(b=>b.setAttribute('aria-expanded',String(b.dataset.act===sourceButton)));
  const panel=picker;
  const choices=current?effortFor(current.id,current.model):null;
  panel.className='modelPicker';
  const {labels,short}=modelEffort;
  if(tune&&choices?.levels.length){
   panel.classList.add('effortPicker');
   panel.setAttribute('aria-label','思考程度');
   const levels=choices.levels;
   panel.innerHTML=`<div class="effortHead">
    ${btn('fastEffort',icon('bolt',18),'','miniControl','最低思考强度')}
    <div><strong id="effortValue" aria-live="polite"></strong>${btn('showModels','<span>'+esc(nameOf(current))+'</span>'+icon('right',14),'','pickerModel','切换模型')}</div>
    ${btn('resetEffort',icon('restore',18),'','miniControl','恢复模型默认')}
   </div>
   <div class="rangeLine"><input id="effortRange" type="range" min="0" max="${levels.length-1}" step="1" aria-label="思考程度"></div>
   <div class="effortTicks">${levels.map(k=>btn('setEffort',short[k],k,'',labels[k])).join('')}</div>`;
   const range=$('effortRange');
   function preview(level){
    const index=Math.max(0,levels.indexOf(level==='auto'?choices.base:level));
    range.value=String(index);
    range.setAttribute('aria-valuetext',labels[level]);
    panel.classList.toggle('byDefault',level==='auto');
    panel.style.setProperty('--amount',String(100*index/(levels.length-1))+'%');
    panel.querySelector('#effortValue').textContent=labels[level];
    for(const el of panel.querySelectorAll('[data-act=setEffort]'))el.setAttribute('aria-pressed',String(el.dataset.val===level));
   }
   async function apply(level){
    if(!current||panel!==picker)return;
    if(busy){preview(current.effort);return}
    preview(level);
    if(current.effort===level)return;
    const updated=accounts.map(a=>a.uid!==current.uid?a:{...a,models:a.models.map(m=>m.model===current.model?{...m,effort:level}:m)});
    try{
     await commit(updated,ref(current));
     if(picker===panel){anchor?.querySelector('[data-act="'+sourceButton+'"]')?.setAttribute('aria-expanded','true');positionPicker()}
    }catch(e){if(current)preview(current.effort);toast(e.message)}
   }
   range.oninput=()=>preview(levels[Number(range.value)]);
   range.onchange=()=>apply(levels[Number(range.value)]);
   range.onpointercancel=()=>current&&preview(current.effort);
   for(const el of panel.querySelectorAll('[data-act=setEffort]'))el.onclick=()=>apply(el.dataset.val);
   panel.querySelector('[data-act=fastEffort]').onclick=()=>apply(levels[0]);
   panel.querySelector('[data-act=resetEffort]').onclick=()=>apply('auto');
   panel.querySelector('[data-act=showModels]').onclick=()=>pickerContents(false);
   preview(current.effort);
  }else{
   const all=accounts.flatMap(a=>a.models.map(m=>resolve([a],{uid:a.uid,model:m.model})));
   panel.setAttribute('aria-label','选择模型');
   panel.innerHTML=`<div class="pickerHead"><span>选择模型</span>${choices?.levels.length?btn('showEffort',icon('effort',15)+labels[current.effort]+icon('right',12),'','pickerEffort','调整思考程度'):''}</div>
    <div class="modelRows">${all.map((c,i)=>{
     const picked=same(c,current),sub=c.id==='xmu'&&locationName(c)?accountName(c).replace('智枢','')+' · '+locationName(c):accountName(c);
     return `<button type="button" class="modelRow" data-act="pickModel" data-val="${i}" aria-pressed="${picked}" title="${esc(displayName(c))}">
      ${icon(c.id==='xmu'?'school':c.id==='custom'?'link':'cube',17)}
      <span>${esc(nameOf(c))}</span><small>${esc(sub)}</small>${picked?icon('check',17):'<i></i>'}
     </button>`;
    }).join('')}</div>
    ${campusHost?.personal&&current?.id==='xmu'?btn('phonePair',phoneLink.paired()?'手机已连接 · 管理':'连接手机','','pairAction'):''}
    <div class="pickerActions">${btn('addModel',icon('add',17)+'添加模型')}${btn('manageModels',icon('filter',16)+'管理')}</div>`;
   for(const el of panel.querySelectorAll('[data-act=pickModel]'))el.onclick=async()=>{
    const picked=all[+el.dataset.val];
    if(busy||panel!==picker)return;
    try{if(!same(picked,current))await commit(accounts,ref(picked));closePicker(true)}
    catch(e){toast(e.message)}
   };
   panel.querySelector('[data-act=addModel]').onclick=()=>{closePicker();settings(null)};
   panel.querySelector('[data-act=manageModels]').onclick=()=>{closePicker();manage()};
   const mobile=panel.querySelector('[data-act=phonePair]');
   if(mobile)mobile.onclick=()=>{closePicker();phoneLink.open()};
   const control=panel.querySelector('[data-act=showEffort]');
   if(control)control.onclick=()=>pickerContents(true);
  }
  positionPicker();
  const active=panel.querySelector('#effortRange,[aria-pressed=true].modelRow')||panel.querySelector('.modelRow');
  if(focus)active?.focus({preventScroll:true});
  if(active?.classList.contains('modelRow'))active.parentNode.scrollTop=Math.max(0,active.offsetTop-active.parentNode.clientHeight/2);
 }
 async function toggle(button,tune=false){
  if(phoneLink.guest()){phoneLink.show();return}
  if(loading)await loading;
  if(busy)return;
  if(!accounts.length||!button?.closest('[data-model-slot]')){settings(current?.uid);return}
  const slot=button.closest('[data-model-slot]');
  const sameButton=picker&&anchor===slot&&sourceButton===button.dataset.act;
  closePicker();
  if(sameButton)return;
  sourceButton=button.dataset.act;anchor=slot;
  picker=document.createElement('div');
  picker.id='modelPicker';picker.setAttribute('role','dialog');
  document.body.append(picker);
  pickerContents(tune,button.matches(':focus-visible'));
 }
 document.addEventListener('pointerdown',e=>{if(picker&&!picker.contains(e.target)&&!anchor.contains(e.target))closePicker()},true);
 document.addEventListener('focusin',e=>{if(picker&&!picker.contains(e.target)&&!anchor.contains(e.target))closePicker()});
 document.addEventListener('keydown',e=>{
  if(!picker)return;
  if(e.key==='Escape'){e.preventDefault();closePicker(true);return}
  if(e.target.id==='effortRange'||!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
  const buttons=[...picker.querySelectorAll('button:not(:disabled)')];
  if(!buttons.length)return;
  e.preventDefault();
  const index=buttons.indexOf(document.activeElement),step=e.key==='ArrowUp'?-1:1;
  buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(index+step+buttons.length)%buttons.length]?.focus();
 });
 window.addEventListener('resize',positionPicker);
 window.addEventListener('scroll',positionPicker,{passive:true});
 window.visualViewport?.addEventListener('resize',positionPicker);

 function manage(){
  if(!accounts.length){settings(null);return}
  showDialog('管理模型',`<div id="accountManager">
   ${accounts.map((a,i)=>`<section class="accountGroup">
    <div class="split"><b>${esc(accountName(a))}</b><small>${a.keep?'已记住':'仅本页'}</small></div>
    ${a.models.map((m,j)=>`<div class="manageRow">
      ${btn('editAccount','<span>'+esc(nameOf({...a,...m}))+'</span>'+(locationName({...a,...m})||'')+icon('pen',14),i+':'+j,'','设置 '+m.model)}
      ${btn('removeModel','移除',i+':'+j,'removeModel')}
    </div>`).join('')}
   </section>`).join('')}
   ${btn('moreModel',icon('add',17)+'添加模型','','link')}
   <p id="manageError" role="alert" class="warn"></p></div>`);
  const box=$('accountManager');
  for(const el of box.querySelectorAll('[data-val]')){
   const [i,j]=el.dataset.val.split(':').map(Number),a=accounts[i],m=a?.models[j];
   if(el.dataset.act==='moreModel')el.onclick=()=>settings(null);
   if(el.dataset.act==='editAccount')el.onclick=()=>settings(a.uid,m.model);
   if(el.dataset.act==='removeModel')el.onclick=async()=>{
    if(!el.dataset.confirm){
     el.dataset.confirm='yes';el.textContent=a.models.length===1?'确认移除连接':'确认移除';return;
    }
    if(busy)return;
    const rest=a.models.filter(v=>v!==m);
    const list=rest.length?accounts.map(v=>v===a?{...a,models:rest}:v):accounts.filter(v=>v!==a);
    try{
     if(!await commit(list,ref(current)))return;
     if(!list.length){$('modal').close();toast('已移除连接')}
     else manage();
    }catch(e){if($('manageError'))$('manageError').textContent=e.message}
   };
  }
 }
 function settings(uid=current?.uid,editModel){
  closePicker();stopCheck();
  const editing=findAccount(uid),adding=!editing&&accounts.length>0;
  const original=editing?.models.find(m=>m.model===(editModel||current?.model))||editing?.models[0];
  const reuse=accounts.map(a=>['use-'+a.uid,accountName(a)+' · 已接入']);
  const rows=[...reuse,...Object.entries(endpoints).map(([id,[name]])=>[id,name])];
  const initial=editing?'use-'+editing.uid:adding&&current?'use-'+current.uid:'xmu';
  showDialog(editing?'模型设置':adding?'添加模型':'接入 AI',`<form id="connectModel" class="modelForm" autocomplete="off">
   <label>服务商${select('provider',rows,initial,'服务商')}</label>
   <label id="endpointWrap" hidden>接口地址<input id="endpoint" type="url" autocomplete="off" spellcheck="false" placeholder="https://…/v1 或完整的对话接口地址"></label>
   <div id="keyWrap"><label>API 密钥<input id="providerKey" type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false" maxlength="1024"></label>
    <section id="campusHelp">
     <div class="split">${out('https://token.xmu.edu.cn/','获取南强智枢密钥','link')}${out('https://token.xmu.edu.cn/models','模型展厅','small')}</div>
     <details id="campusSupport"><summary>接入说明</summary>
     <p>连接校园网或学校 VPN，统一身份登录后，进入「控制台 → API 密钥 → 创建」。</p>
     ${campusExtension||campusHost?'':'<p>电脑上解压 Windows 免安装版，打开 Luwen.exe 后在浏览器里接入。手机和电脑连同一个网络，在电脑的模型菜单点「连接手机」，用手机相机扫码，再核对数字。</p><p>也可在 Chrome 或 Edge 的扩展管理页打开开发者模式，加载解压后的文件夹，再从鹭问扩展接入。</p>'}</details>
     ${campusExtension?'':campusHost?`<p class="campusDownload">${campusHost.personal?'本机通过校园网或学校 VPN 连接，关闭程序后停止。':'此站点会转发密钥及研究内容，请确认站点由你信任的单位管理。'}</p>`:`<div class="campusDownload">校园网或学校 VPN 内使用。普通网页直连受限。<br>${downloadBundle('windows','Windows 免安装版')} · ${downloadBundle('extension','浏览器扩展')}<br><button type="button" id="phoneHelp" class="link">手机如何连接电脑？</button></div>`}
    </section>
   </div>
   <div class="modelFields">
    <div class="modelChoice"><div class="split"><label for="campusMode" id="chooseLabel">模型</label>${btn('readModels',icon('refresh',13)+'读取列表','','readModels','读取可用模型列表')}</div>
      <div id="campusWrap"><select id="campusMode" aria-label="选择模型"></select></div>
      <div id="modelWrap"><input id="modelId" autocomplete="off" autocapitalize="off" aria-label="模型 ID" spellcheck="false" maxlength="160" placeholder="输入模型 ID"></div>
    </div>
    <div id="levelWrap" hidden><label for="modelLevel">思考程度</label><select id="modelLevel" aria-label="思考程度"></select></div>
   </div>
   <details id="additionalModels" hidden><summary>同时添加其他模型<span id="extraCount"></span></summary>
    <input type="search" id="modelSearch" placeholder="搜索模型 ID" aria-label="搜索可用模型" autocomplete="off">
    <div id="extraChoices"></div></details>
   <div id="saveWrap"><label class="rememberChoice" ${savedModel.available?'':'hidden'}><input type="checkbox" id="rememberModel">记住此设备</label>
    <p class="muted" id="saveHint"></p></div>
   <p class="muted"><b id="receiver"></b>。<span id="modelHint"></span>${btn('usage','用量说明','','usageLink')}</p>
   <div id="usageInfo" class="muted" hidden>读取列表仅获取模型名称。测试连接调用一次，讨论一次，设计或修改方案最多两次。较深的思考通常需要更多时间和词元。</div>
   <div id="connectionStatus" role="status"></div>
   <div class="connectButtons">${editing?btn('disconnect',editing.keep?'断开并忘记':'断开连接','','removeModel'):''}
    ${btn('testModel','测试连接','','secondary')}<button type="submit" class="primary">${editing?'保存并启用':adding?'添加并启用':'启用模型'}</button>
   </div>
  </form>`);
  if($('phoneHelp'))$('phoneHelp').onclick=()=>{$('campusSupport').open=true;$('campusSupport').scrollIntoView({block:'nearest'})};
  const form=$('connectModel'),provider=$('provider'),endpoint=$('endpoint'),key=$('providerKey'),model=$('modelId');
  const status=$('connectionStatus'),remember=$('rememberModel'),options=$('campusMode'),level=$('modelLevel');
  const extras=$('additionalModels'),extraChoices=$('extraChoices'),search=$('modelSearch');
  const submit=form.querySelector('[type=submit]'),test=form.querySelector('[data-act=testModel]'),read=form.querySelector('[data-act=readModels]');
  const linked=()=>provider.value.startsWith('use-')?findAccount(provider.value.slice(4)):null;
  const service=()=>linked()?.id||provider.value;
  const chosen=()=>options.value||model.value.trim();
  const report=(text='',cls='')=>{status.className=cls;status.textContent=text};
  const lock=state=>{submit.disabled=test.disabled=read.disabled=state};
  let explicitLevel=null,discovered=false;
  function reset(){
   stopCheck();report();lock(false);
   const item=form.querySelector('[data-act=disconnect]');
   if(item?.dataset.confirm){delete item.dataset.confirm;item.textContent=editing.keep?'断开并忘记':'断开连接'}
  }
  function explain(){
   $('saveHint').textContent=remember.checked?'本浏览器下次可用这把密钥。共用设备请勿勾选。':savedModel.available?'仅本页可用，刷新后需重新输入。':'仅本页可用。长期使用可在扩展或 HTTPS 网页中记住密钥。';
  }
  function host(){
   try{$('receiver').textContent=service()==='xmu'&&campusHost?campusHost.label:new URL(urlFor(service(),endpoint.value)).host}
   catch{$('receiver').textContent='你指定的 HTTPS 服务'}
  }
  function refreshLevel(){
   const id=service(),name=chosen(),spec=effortFor(id,name);
   const saved=linked()?.models.find(m=>m.model===name);
   const value=explicitLevel||saved?.effort||defaultFor(id,name);
   $('levelWrap').hidden=!spec.levels.length;
   level.replaceChildren(...['auto',...spec.levels].map(v=>new Option(modelEffort.labels[v],v)));
   level.value=supported(id,name,value)?value:'auto';
   $('modelHint').textContent=id==='xmu'?(name==='local'?'校内部署。':name===campusModels[0][0]?'云端运行。':''):'';
   $('modelWrap').hidden=!!options.value;
   $('chooseLabel').htmlFor=options.value?'campusMode':'modelId';
  }
  function extraSelection(){
   return [...extraChoices.querySelectorAll('input:checked')].map(el=>el.value).filter(v=>v!==chosen());
  }
  function showExtra(){
   const filter=search.value.trim().toLowerCase(),name=chosen();
   const choices=[...extraChoices.querySelectorAll('input')];
   for(const el of choices)el.parentElement.hidden=el.value===name||!el.value.toLowerCase().includes(filter);
   const count=extraSelection().length;
   $('extraCount').textContent=count?' · '+count+' 个':'';
   extras.hidden=!choices.some(el=>el.value!==name);
  }
  search.oninput=showExtra;
  extraChoices.onchange=showExtra;
  search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()};
  function setChoices(ids,selected){
   const items=[...new Set(ids)];
   options.replaceChildren(...items.map(v=>new Option(service()==='xmu'?campusName(v)||v:v,v)),new Option('手动输入模型 ID…',''));
   options.value=items.includes(selected)?selected:'';
   $('campusWrap').hidden=!items.length;
   model.value=options.value?'':selected;
   extraChoices.replaceChildren();search.value='';extras.open=false;
   if(discovered){
    const added=new Set(linked()?.models.map(m=>m.model));
    const visible=items.filter(v=>!added.has(v));
    search.hidden=visible.length<8;
    for(const id of visible){
     const option=document.createElement('label'),item=document.createElement('input');
     item.type='checkbox';item.value=id;
     item.checked=service()==='xmu'&&!!campusName(id);
     option.append(item,document.createTextNode(id));extraChoices.append(option);
    }
   }
   showExtra();refreshLevel();
  }
  function change(){
   reset();discovered=false;explicitLevel=null;
   key.value='';
   const a=linked(),id=service(),school=id==='xmu';
   const using=a&&!editing;
   const target=original?.model||(!a?endpoints[id][1]:school?a.models[0].model:'');
   $('keyWrap').hidden=$('saveWrap').hidden=!!using;
   $('endpointWrap').hidden=id!=='custom'||!!using;endpoint.disabled=id!=='custom'||!!a;
   $('campusHelp').hidden=!school||!!editing;
   key.placeholder=editing?'留空沿用已接入的密钥':school?'粘贴南强智枢 API 密钥':'粘贴 API Key 或网关令牌';
   remember.checked=!!a?.keep;explain();
   endpoint.value=a?.id==='custom'?a.url:'';
   host();
   const presets=school?[...campusModels.map(row=>row[0]),...(a?.models||[]).map(m=>m.model)]:[];
   setChoices(presets,target);
  }
  function readSettings(listOnly=false){
   const a=linked(),id=service();
   const url=a?.url||urlFor(id,endpoint.value);
   const credential=(a&&!editing?'':key.value.trim())||a?.key||'';
   const c=validateConfig(id,listOnly?'model-list':chosen(),credential,url);
   return {...c,effort:level.value||'auto'};
  }
  provider.disabled=!!editing;
  provider.onchange=change;change();
  remember.onchange=explain;
  form.querySelector('[data-act=usage]').onclick=()=>{$('usageInfo').hidden=!$('usageInfo').hidden};
  endpoint.oninput=()=>{changeAddress();host()};
  function changeAddress(){
   key.value='';remember.checked=false;explain();reset();
   discovered=false;explicitLevel=null;setChoices([],'');
  }
  options.onchange=()=>{reset();explicitLevel=null;model.value='';showExtra();refreshLevel();if(!options.value)model.focus()};
  key.oninput=()=>{
   reset();
   if(discovered){discovered=false;explicitLevel=null;setChoices(service()==='xmu'?campusModels.map(r=>r[0]):[],endpoints[service()][1])}
  };
  model.oninput=()=>{reset();explicitLevel=null;showExtra();refreshLevel()};
  level.onchange=()=>{reset();explicitLevel=level.value};
  async function runCheck(fetchList){
   if(busy||checking)return;
   let cfg;
   try{cfg=readSettings(fetchList)}catch(err){report(err.message,'warn');return}
   const task=checking=new AbortController();
   lock(true);report(fetchList?'正在读取模型列表…':'正在测试连接…');
   try{
    if(fetchList){
     const ids=await listModels(cfg,task.signal);
     if(checking!==task)return;
     const name=chosen();discovered=true;explicitLevel=null;
     setChoices(ids,ids.includes(name)?name:ids[0]);
     report('已读取 '+ids.length+' 个模型。','ok');
     options.focus();
    }else{
     await invoke(cfg,'Reply with OK only.','OK',task.signal,true);
     if(checking===task)report('连接成功，已收到模型回复。','ok');
    }
   }catch(err){
    if(checking===task){
     report(err.message,'warn');
     if(cfg.id==='xmu'&&$('campusSupport')&&err.message.includes('跨域'))$('campusSupport').open=true;
    }
   }finally{if(checking===task){checking=null;lock(false)}}
  }
  test.onclick=()=>runCheck(false);read.onclick=()=>runCheck(true);

  form.onsubmit=async e=>{
   e.preventDefault();
   if(busy||checking)return;
   lock(true);
   try{
    const c=readSettings(),a=linked();
    const match=accounts.find(v=>v.id===c.id&&v.url===c.url&&v.key===c.key);
    if(editing&&match&&match!==editing)throw new Error('这把密钥已经接入，请直接在原连接中添加模型。');
    if(!a&&match&&match.keep!==remember.checked)throw new Error('这把密钥已接入，请在服务商里选择对应的「已接入」连接。');
    const source=a||match;
    const keep=source&&!editing?source.keep:remember.checked&&savedModel.available;
    const entry={model:c.model,effort:c.effort};
    const entries=source?source.models.map(m=>m.model===c.model?entry:m):
      (discovered?[entry]:initialModels(c.id,c.model,c.effort));
    if(!entries.some(m=>m.model===c.model))entries.push(entry);
    for(const name of extraSelection())entries.push({model:name,effort:defaultFor(c.id,name)});
    const group=withModels({...c,uid:source?.uid||newId(),keep},entries);
    const list=source?accounts.map(v=>v===source?group:v):[...accounts,group];
    if(!await commit(list,{uid:group.uid,model:c.model}))return;
    key.value='';$('modal').close();
    $('q')?.focus({preventScroll:true});
   }catch(err){report(err.message,'warn')}
   finally{lock(false)}
  };
  const disconnect=form.querySelector('[data-act=disconnect]');
  if(disconnect)disconnect.onclick=async()=>{
   if(busy)return;
   if(editing.models.length>1&&!disconnect.dataset.confirm){
    disconnect.dataset.confirm='yes';disconnect.textContent='确认断开';
    report('这将移除该连接下的 '+editing.models.length+' 个模型。','warn');return;
   }
   stopCheck();lock(true);
   try{
    if(!await commit(accounts.filter(a=>a!==editing),ref(current)))return;
    key.value='';$('modal').close();toast(editing.keep?'已从此浏览器移除连接':'已断开连接');
   }catch(e){report(e.message,'warn')}
   finally{lock(false)}
  };
  $('modal').addEventListener('close',()=>{key.value='';if(!form.isConnected||!$('modal').open)stopCheck()},{once:true});
 }
 window.addEventListener('pagehide',()=>{
  closePicker();stopCheck();epoch++;generation++;accounts=[];current=null;revision=null;
  if($('providerKey'))$('providerKey').value='';
  if($('connectModel')||$('accountManager')||$('sendReview'))$('modal').close();
  if(S.researchJob)finishPending();
 });
 window.addEventListener('pageshow',()=>{update();loading=loadAccounts(true)});
 return Object.freeze({active,badge,settings,label,toggle,update,closePicker,secretFree,identity:()=>generation,
   canPair:()=>campusHost?.personal&&current?.id==='xmu',
   peerChanged:()=>{generation++;if(S.researchJob)finishPending();closePicker();update()},
   name:()=>phoneLink.guest()?phoneLink.name():current?nameOf(current):'',
   start:signal=>{
    if(phoneLink.guest())return phoneLink.start(signal);
    const chosen=current;
    // Both design and review use the model and effort chosen at submission.
    return (system,input)=>invoke(chosen,system,input,signal);
   }});
})();
