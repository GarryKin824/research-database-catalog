const repository='https://github.com/GarryKin824/research-database-catalog';
function downloadBundle(kind,title){
 const zip={extension:'luwen-extension.zip',agent:'luwen-agent.zip',skill:'luwen-skill.zip'}[kind];
 if(!zip)return '';
 const local=document.querySelector('meta[name="luwen-downloads"]')&&/^https?:$/.test(location.protocol);
 return `<a href="${local?zip:repository+'/raw/refs/heads/main/docs/'+zip}" ${local?'download':'target="_blank" rel="noopener noreferrer"'} class="link" data-package="${kind}">${esc(title)}${icon('download',14)}</a>`;
}
// Plaintext credentials never go into page state, URLs, messages, exports or localStorage.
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
 let current=null,checking=null,generation=0,remembered=false,busy=false,changes=null;
 if(savedModel.available&&globalThis.BroadcastChannel){
  try{
   changes=new BroadcastChannel('luwen.connection.changes');
   changes.onmessage=()=>{
    if(!remembered)return;
    clean();if(S.researchJob)finishPending();
    if($('connectModel'))$('modal').close();
    update();toast('另一页已更改或移除本机连接，本页已断开。');
   };
  }catch{}
 }
 const campusModels=[['deepseek-v4.1-flash','DeepSeek V4.1 Flash · 云端'],['local','GLM 5.3 Flash · 校内']];
 const campusExtension=location.protocol==='chrome-extension:';
 const label=()=>current?.id==='xmu'?(current.model==='local'?'南强 · 校内':'南强 · 云端'):current?.id==='custom'?'自定义模型':endpoints[current?.id]?.[0]||'接入 AI';
 const active=()=>!!current;
 const secretFree=(v,c=current)=>typeof v==='string'&&(!c||!v.includes(c.key));
 const badge=()=>btn('model',icon('cube',16)+'<span>'+esc(label())+'</span>'+(active()?'':'<span class="campusQuick">南强智枢</span>')+icon('down',14),'','modelBadge'+(active()?' connected':''),active()?'管理模型与密钥':'接入 AI · 南强智枢或其他模型');
 function update(){
  for(const slot of document.querySelectorAll('[data-model-slot]'))slot.innerHTML=badge();
  if($('q')&&!S.file)$('q').placeholder=current?'写下研究想法，交给'+label()+'…':'写下你的想法，或粘贴一段论文…';
 }
 function clean(){generation++;current=null;remembered=false;checking?.abort();checking=null}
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
  if(id==='xmu'&&!campusModels.some(row=>row[0]===model))throw new Error('请选择南强智枢的模型。');
  if(!Object.hasOwn(endpoints,id))throw new Error('请选择服务商。');
  const url=urlFor(id,address);
  if(!/^[a-z0-9][a-z0-9_.:\/@+-]{0,159}$/i.test(model))throw new Error('请填写账户可用的模型 ID。');
  if(!/^[!-~]{6,1024}$/.test(key))throw new Error('请填写有效的 API Key 或网关令牌。');
  if(url.includes(key)||model.includes(key))throw new Error('密钥只能填写在密钥栏。');
  return Object.freeze({id,model,key,url});
 }
 function readSettings(){
  const id=$('provider').value;
  if(!Object.hasOwn(endpoints,id))throw new Error('请选择服务商。');
  const url=urlFor(id,$('endpoint').value);
  const model=id==='xmu'?$('campusMode').value:$('modelId').value.trim();
  const key=$('providerKey').value.trim()||(id===current?.id&&url===current.url?current.key:'');
  return validateConfig(id,model,key,url);
 }
 async function restore(){
  if(!savedModel.available||current||busy)return;
  const previous=generation;
  try{
   const old=await savedModel.load();
   if(!old||generation!==previous||current||busy||$('connectModel')||$('q')?.value)return;
   const config=validateConfig(old.id,old.model,old.key,old.url);
   if(config.url!==old.url)throw new Error();
   generation++;current=config;remembered=true;update();
  }catch{
   // Damaged data or a disabled database must never send a request.
  }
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
 async function invoke(c,system,input,signal,test=false){
  if(!c)throw new Error('请重新接入模型。');
  const body={model:c.model,messages:[{role:'user',content:input}]};
  const headers={'Content-Type':'application/json'};
  const cap=c.id==='xmu'?(test?800:5600):(test?256:3200);
  if(c.id==='claude'){
   Object.assign(headers,{'x-api-key':c.key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'});
   Object.assign(body,{system,max_tokens:cap});
  }else{
   headers.Authorization='Bearer '+c.key;
   body.messages.unshift({role:'system',content:system});
   if(c.id==='openai')Object.assign(body,{max_completion_tokens:cap,store:false});
   else body.max_tokens=cap;
   if(c.id==='deepseek')body.thinking={type:'disabled'};
   if(c.id==='qwen')body.enable_thinking=false;
  }
  if(!secretFree(input,c))throw new Error('问题中包含密钥，请先移除。');
  const controller=new AbortController();
  const stop=()=>controller.abort();
  if(signal.aborted)stop();else signal.addEventListener('abort',stop,{once:true});
  const timer=setTimeout(stop,c.id==='xmu'?(test?60000:180000):(test?24000:90000));
  try{
   const res=await fetch(c.url,{method:'POST',mode:'cors',headers,body:JSON.stringify(body),signal:controller.signal,
     credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
   if(!res.ok){
    await res.body?.cancel().catch(()=>{});
    if(c.id==='xmu'){
     if(res.status===401)throw new Error('南强智枢未接受密钥，请核对控制台中的 API 密钥。');
     if(res.status===403)throw new Error('请连接校园网或学校 VPN，并检查密钥的 IP 限制。');
     if(res.status===429)throw new Error('南强智枢暂时限流，请稍后重试或在控制台查看剩余额度。');
    }
    throw new Error(failures[res.status]||'模型服务暂不可用（HTTP '+res.status+'）。');
   }
   const raw=await readBody(res);
   const content=c.id==='claude'?raw?.content:raw?.choices?.[0]?.message?.content;
   const reply=Array.isArray(content)?content.filter(p=>p?.type==='text').map(p=>p.text).join('\n'):content;
   if(typeof reply!=='string'||!reply.trim())throw new Error('模型没有返回回答。请核对接口，或换用非推理模式的对话模型。');
   if(!secretFree(reply,c))throw new Error('已阻止包含密钥的输出。');
   return reply.trim();
  }catch(e){
   if(signal.aborted)throw new Error('已停止本次请求。');
   if(controller.signal.aborted)throw new Error('模型响应超时。可缩短问题后重试。');
   if(e instanceof TypeError||e?.name==='NetworkError'){
    if(c.id==='xmu')throw new Error('请先连接校园网或学校 VPN。'+(campusExtension?'请检查扩展是否获准访问南强智枢。':'若浏览器限制跨域，请在鹭问浏览器扩展中接入南强智枢。'));
    throw new Error('无法直连，可能是网络或跨域限制。可改用自己的 HTTPS 兼容网关。');
   }
   throw e;
  }finally{clearTimeout(timer);signal.removeEventListener('abort',stop)}
 }
 function settings(){
  const initial=current?.id||'xmu';
  const rows=Object.entries(endpoints).map(([id,[name]])=>[id,name]);
  showDialog('接入 AI',`<form id="connectModel" class="modelForm" autocomplete="off">
   ${current?`<div class="activeModel">${icon('check',16)}<span>本页正在使用 ${esc(current.id==='xmu'?label():current.model)}</span>${btn('disconnect',remembered?'断开并忘记':'断开并清除','','link')}</div>`:''}
   <label>服务商${select('provider',rows,initial,'服务商')}</label>
   <label id="endpointWrap" hidden>接口地址<input id="endpoint" type="url" autocomplete="off" spellcheck="false" placeholder="https://…/v1 或完整的对话接口地址"></label>
   <label id="campusWrap">模型${select('campusMode',campusModels,current?.id==='xmu'?current.model:endpoints.xmu[1],'南强智枢模型')}</label>
   <label id="modelWrap">模型 ID<input id="modelId" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="160" placeholder="填写服务商提供的模型 ID"></label>
   <section id="campusHelp">
    <div class="split">${out('https://token.xmu.edu.cn/','去南强智枢获取密钥','link')}${out('https://token.xmu.edu.cn/models','模型列表','small')}</div>
    <p>校园网或学校 VPN 下，统一身份登录 → 控制台 → API 密钥 → 创建。</p>
    ${campusExtension?'':`<div class="campusDownload">网页直连受限时，推荐${downloadBundle('extension','下载鹭问扩展')||'使用鹭问扩展'}。</div><details id="campusSupport"><summary>怎么安装？</summary><p>解压扩展包，在 Chrome 或 Edge 扩展管理页开启开发者模式，加载解压后的文件夹。从扩展打开鹭问，选择南强智枢。</p></details>`}
   </section>
   <label>API 密钥<input id="providerKey" type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false" maxlength="1024"></label>
   <label class="rememberChoice" ${savedModel.available?'':'hidden'}><input type="checkbox" id="rememberModel" ${remembered?'checked':''}>记住此设备，下次自动接入</label>
   <p class="muted" id="saveHint"></p>
   <p class="muted">问题、方案和公开资料摘要直达 <b id="receiver"></b>。<span id="modelHint"></span>${btn('usage','额度说明','','usageLink')}</p>
   <div id="usageInfo" class="muted" hidden>每次研究或追问最多调用模型两次，分别用于设计和复核。测试连接调用一次。均使用所选账户额度。</div>
   <div id="connectionStatus" role="status"></div>
   <div class="connectButtons">${btn('testModel','测试连接','','secondary')}<button type="submit" class="primary">${current?'保存设置':'启用模型'}</button></div>
  </form>`);
  const form=$('connectModel'),provider=$('provider'),endpoint=$('endpoint'),key=$('providerKey'),model=$('modelId');
  const status=$('connectionStatus'),remember=$('rememberModel');
  function explain(){
   $('saveHint').textContent=remember.checked?'仅在个人设备上勾选。此浏览器可自动使用已保存的密钥。':savedModel.available?'本页可连续提问，刷新后需重新输入。':'单文件可连续提问。长期使用请在扩展或 HTTPS 网页中记住密钥。';
  }
  remember.onchange=explain;
  form.querySelector('[data-act=usage]').onclick=()=>{$('usageInfo').hidden=!$('usageInfo').hidden};
  function reset(){
   checking?.abort();checking=null;status.textContent='';status.className='';
   form.querySelector('[data-act=testModel]').disabled=false;
   form.querySelector('[type=submit]').disabled=false;
  }
  function host(){
   try{$('receiver').textContent=new URL(urlFor(provider.value,endpoint.value)).host}
   catch{$('receiver').textContent='你指定的 HTTPS 服务'}
  }
  function setHint(){
   const school=provider.value==='xmu';
   $('modelHint').textContent=school?($('campusMode').value==='local'?'校内部署，响应可能较慢。':'所选模型在云端运行。'):'请使用限额密钥或自管网关令牌。';
  }
  function change(restore=false){
   const id=provider.value;reset();key.value='';
   $('endpointWrap').hidden=id!=='custom';endpoint.disabled=id!=='custom';
   const school=id==='xmu';
   $('campusWrap').hidden=$('campusHelp').hidden=!school;
   $('modelWrap').hidden=school;
   remember.checked=!!(remembered&&id===current?.id);explain();
   key.placeholder=current?.id===id&&(id!=='custom'||restore)?'留空继续使用当前密钥':school?'粘贴南强智枢 API 密钥':'粘贴 API Key 或网关令牌';
   setHint();
   endpoint.value=restore&&id==='custom'?current?.url||'':'';
   model.value=restore&&current?current.model:endpoints[id][1];host();
  }
  change(true);
  provider.onchange=()=>change(false);
  $('campusMode').onchange=()=>{reset();setHint()};
  endpoint.oninput=()=>{key.value='';key.placeholder='粘贴该接口的密钥或令牌';remember.checked=false;explain();reset();host()};
  model.oninput=key.oninput=reset;
  form.onsubmit=async e=>{
   e.preventDefault();
   if(busy||checking)return;
   let next;
   try{next=readSettings()}catch(err){status.className='warn';status.textContent=err.message;return}
   const store=remember.checked&&savedModel.available,was=remembered;
   const submit=form.querySelector('[type=submit]'),test=form.querySelector('[data-act=testModel]');
   busy=true;submit.disabled=test.disabled=true;
   const before=generation;
   try{
    if(store)await savedModel.save(next);
    else if(was)await savedModel.forget();
    if(was||store)changes?.postMessage('updated');
    if(generation!==before)return;
    clean();current=next;remembered=store;key.value='';$('modal').close();update();
    toast(store?'已记住 '+label():'已启用 '+label());
   }catch{
    status.className='warn';
    status.textContent=store?'浏览器无法保存。取消勾选可仅在本页使用。':'无法清除本机连接。请检查浏览器存储权限。';
   }finally{busy=false;submit.disabled=test.disabled=false}
  };
  form.querySelector('[data-act=testModel]').onclick=async e=>{
   if(busy)return;
   reset();
   let cfg;
   try{cfg=readSettings()}catch(err){status.className='warn';status.textContent=err.message;return}
   const task=checking=new AbortController();
   e.currentTarget.disabled=true;form.querySelector('[type=submit]').disabled=true;
   status.textContent='正在测试连接…';
   try{
    await invoke(cfg,'Reply with OK only.','OK',task.signal,true);
    if(checking===task){status.textContent='连接成功，已收到模型回复。';status.className='ok'}
   }catch(err){if(checking===task){
    status.className='warn';status.textContent=err.message;
    if(cfg.id==='xmu'&&$('campusSupport')&&err.message.includes('跨域'))$('campusSupport').open=true;
   }}
   finally{
    if(checking===task){checking=null;form.querySelector('[data-act=testModel]').disabled=false;form.querySelector('[type=submit]').disabled=false}
   }
  };
  $('modal').addEventListener('close',()=>{key.value='';checking?.abort();checking=null},{once:true});
 }
 async function disconnect(){
  if(busy)return;
  busy=true;
  const was=remembered;
  clean();update();
  if($('providerKey'))$('providerKey').value='';
  try{
   if(was){await savedModel.forget();changes?.postMessage('forgotten')}
   $('modal').close();toast(was?'已从此浏览器移除密钥':'已清除本页密钥');
  }catch{
   $('modal').close();toast('本页已断开，设备记录删除失败。请清除此网站的浏览器数据。');
  }finally{busy=false}
 }
 window.addEventListener('pagehide',()=>{
  clean();if($('providerKey'))$('providerKey').value='';
 });
 window.addEventListener('pageshow',()=>{update();restore()});
 return Object.freeze({active,badge,settings,label,disconnect,update,secretFree,identity:()=>generation,
     request:(system,input,signal)=>invoke(current,system,input,signal)});
})();
