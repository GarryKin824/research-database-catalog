// Phone and desktop exchange encrypted SDP through the public site. No relay
// servers, no public ICE servers, no transfer of the campus credential.
const phoneLink=(()=>{
 const site='https://luwen.unitedape.chatgpt.site';
 let fragment=location.origin===site&&location.hash.match(/^#phone=([A-Za-z0-9_-]{43})$/)?.[1];
 if(fragment)history.replaceState(null,'',location.pathname);
 const utf=new TextEncoder(),decode=new TextDecoder();
 const encode=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'');
 const unpack=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0));
 const fresh=n=>crypto.getRandomValues(new Uint8Array(n));
 const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 let live=null;
 const hosting=()=>!!live?.host;
 const paired=()=>!!live?.approved;
 const guest=()=>paired()&&!live.host;
 const name=()=>guest()?live.label:'';
 function disconnect(s=live,notice=''){
  if(!s||live!==s)return;
  live=null;
  clearTimeout(s.timer);clearInterval(s.ticker);s.ctrl.abort();
  s.job?.abort();s.pending?.reject(new Error('已断开电脑，请重新扫码。'));
  s.pc?.close();s.channel?.close();s.secret=null;
  if(s.approved)modelSession.peerChanged();
  if($('linkCode'))$('linkCode').replaceChildren();
  if(notice)toast(notice);
 }
 const error='连接未完成。请让手机和电脑连接同一网络，用系统浏览器重新扫码。';
 function failed(s,reason=error){
  if(live!==s)return;
  disconnect(s);
  if($('linkStatus'))$('linkStatus').textContent=reason;
  else toast(reason);
  $('linkCode')?.replaceChildren();$('allowPhone')?.remove();
 }
 function expire(s){
  clearTimeout(s.timer);
  s.timer=setTimeout(()=>s.approved?disconnect(s,'手机连接已过期。'):failed(s,'配对已过期，请在电脑上重新生成二维码。'),s.approved?30*60*1000:120000);
 }
 async function signal(s,kind,out){
  const role='luwen-phone-v1:'+kind;
  const raw=unpack(s.secret);
  const id=encode(await crypto.subtle.digest('SHA-256',utf.encode(role+':'+s.secret)));
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
  const data={id},aad=utf.encode(role);
  if(out){
   const iv=fresh(12);
   const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,utf.encode(out));
   data.box=encode([...iv,...new Uint8Array(encrypted)]);
  }
  while(live===s){
   const res=await fetch(site+'/api/phone',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
    signal:s.ctrl.signal,mode:'cors',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
   if(!res.ok)throw Error();
   if(out)return;
   if(res.status===204){await delay(1600);continue}
   const box=unpack(await res.text());
   const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:box.slice(0,12),additionalData:aad},key,box.slice(12));
   const sdp=decode.decode(plain);
   if(!/^a=candidate:.* typ host\b/m.test(sdp)||!sdp.includes('m=application ')||/^m=(?!application )|^a=candidate:.* typ (?!host\b)/m.test(sdp))throw Error();
   return sdp;
  }
  throw Error();
 }
 async function describe(pc,offer){
  await pc.setLocalDescription(await (offer?pc.createOffer():pc.createAnswer()));
  for(let i=0;i<80&&pc.iceGatheringState!=='complete';i++)await delay(100);
  const sdp=pc.localDescription.sdp;
  if(!/^a=candidate:.* typ host\b/m.test(sdp))throw Error();
  return sdp;
 }
 function showStatus(s,text){
  if(live===s&&$('linkStatus'))$('linkStatus').textContent=text;
 }
 function start(host,secret,label=''){
  disconnect();
  const s=live={host,secret,label,ctrl:new AbortController(),approved:false};
  expire(s);
  showDialog(host?'连接自己的手机':'使用电脑的南强智枢',`<section class="pairBody">
   <div id="linkCode"></div><p id="linkStatus" role="status">正在连接…</p>
   <p class="muted">${host?'两台设备连接同一网络。仅用自己的手机扫码，配对后手机将使用本机的模型额度。':'两台设备连接同一网络。研究内容通过局域网发送到电脑，由电脑使用当前模型。手机无需输入密钥。'}</p>
   <div class="actions"><button id="stopPhone" type="button" class="secondary">取消</button></div></section>`);
  $('stopPhone').onclick=()=>{$('modal').close();disconnect(s)};
  $('modal').addEventListener('close',()=>{if(!s.approved)disconnect(s)},{once:true});
  return s;
 }
 function mark(s){
  if(live!==s)return;
  s.approved=true;s.secret=null;expire(s);
  $('linkCode')?.replaceChildren();
  modelSession.peerChanged();
  $('modal').close();toast('手机和电脑已连接');
 }
 function send(s,obj){
  if(live!==s||s.channel?.readyState!=='open')throw Error();
  const str=JSON.stringify(obj);
  if(str.length>220000||s.channel.bufferedAmount>1000000)throw Error();
  for(let i=0;i<str.length;i+=3200){
   // JSON-encode chunks as UTF-8 bytes so surrogate pairs survive a split.
   const a=str.slice(i,i+3200);
   s.channel.send((i+3200>=str.length?'!':'+')+JSON.stringify(a));
  }
 }
 async function receive(s,msg){
  if(!s.approved){
   if(!s.host&&s.checked&&msg.type==='ready'&&typeof msg.label==='string'&&msg.label.length<=200){
    s.label=msg.label;mark(s);return;
   }
   throw Error();
  }
  if(!Number.isSafeInteger(msg.id))throw Error();
  if(s.host){
   if(msg.type==='cancel'){
    if(s.last===msg.id)s.job?.abort();
    return;
   }
   if(msg.type!=='research'||s.job||msg.id<=(s.last||0)||typeof msg.input!=='string'||msg.input.length>64000)throw Error();
   if(!modelSession.canPair()||!modelSession.secretFree(msg.input))throw Error();
   const body=JSON.parse(msg.input);
   if(!body||typeof body.task!=='string'||(!body.trial&&typeof body.input!=='string'))throw Error();
   const ctrl=s.job=new AbortController();s.last=msg.id;
   try{
    expire(s);
    const content=await modelSession.start(ctrl.signal)(researchSystem,msg.input);
    if(!modelSession.secretFree(content))throw Error();
    if(live===s)send(s,{type:'result',id:msg.id,content});
   }catch{
    if(live===s)send(s,{type:'fail',id:msg.id});
   }finally{s.job=null}
  }else if(msg.id===s.pending?.id){
   if(msg.type==='result'&&typeof msg.content==='string')s.pending.resolve(msg.content);
   else s.pending.reject(new Error('电脑未能完成请求，请在电脑上检查模型与校园网。'));
  }
 }
 async function verifyChannel(s){
  if(live!==s)return;
  const fingerprint=d=>d.sdp.match(/^a=fingerprint:sha-256 ([0-9A-F:]+)\r?$/im)?.[1].toUpperCase();
  const peers=[s.pc.localDescription,s.pc.remoteDescription];
  if(!s.host)peers.reverse();
  const ids=peers.map(fingerprint);
  if(ids.some(k=>!k))throw Error();
  const hash=await crypto.subtle.digest('SHA-256',utf.encode(['luwen-pair-v1',s.secret,...ids].join('|')));
  if(live!==s)return;
  const pin=String(new DataView(hash).getUint32(0)%1000000).padStart(6,'0');
  $('linkCode').textContent=pin;
  s.checked=true;
  showStatus(s,s.host?'核对手机上的六位数，只允许自己的设备连接。':'核对电脑上的六位数，再在电脑上点「允许连接」。');
  if(s.host){
   $('stopPhone').insertAdjacentHTML('afterend','<button id="allowPhone" type="button" class="primary">允许连接</button>');
   $('allowPhone').onclick=()=>{
    if(live!==s||!modelSession.canPair())return failed(s);
    try{send(s,{type:'ready',label:s.label});mark(s)}catch{failed(s)}
   };
  }
 }
 function bind(s,ch){
  if(live!==s||s.channel||ch.label!=='luwen-research'||!ch.ordered){ch.close();return}
  s.channel=ch;let buffer='';
  ch.onopen=()=>verifyChannel(s).catch(()=>failed(s));
  ch.onmessage=({data})=>{
   try{
    if(typeof data!=='string'||!['+','!'].includes(data[0])||data.length>21000)throw Error();
    const part=JSON.parse(data.slice(1));
    if(typeof part!=='string')throw Error();
    buffer+=part;
    if(buffer.length>220000)throw Error();
    if(data[0]==='!'){
     const msg=JSON.parse(buffer);buffer='';receive(s,msg).catch(()=>failed(s));
    }
   }catch{failed(s)}
  };
  ch.onclose=()=>s.approved?disconnect(s,'设备连接已断开。'):failed(s);
 }
 async function run(s){
  try{
   const pc=s.pc=new RTCPeerConnection({iceServers:[]});
   pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed')failed(s)};
   if(s.host){
    bind(s,pc.createDataChannel('luwen-research'));
    await signal(s,'offer',await describe(pc,true));
    if(live!==s)return;
    const url=site+'/#phone='+s.secret;
    const qr=qrcode(0,'M');qr.addData(url);qr.make();
    $('linkCode').innerHTML=qr.createSvgTag(5,20);
    showStatus(s,'用手机相机扫码，在系统浏览器中打开。二维码两分钟内有效。');
    const answer=await signal(s,'answer');
    await pc.setRemoteDescription({type:'answer',sdp:answer});
   }else{
    pc.ondatachannel=e=>bind(s,e.channel);
    await pc.setRemoteDescription({type:'offer',sdp:await signal(s,'offer')});
    await signal(s,'answer',await describe(pc,false));
    showStatus(s,'正在与电脑建立局域网连接…');
   }
  }catch{failed(s)}
 }
 function show(){
  if(!live)return;
  showDialog('设备连接',`<section class="pairBody"><p>${esc(live.label)} · 已连接</p><p>请保持电脑页面打开。关闭任一页面或 30 分钟无请求时断开。</p><button type="button" class="secondary" id="disconnectPeer">断开连接</button></section>`);
  $('disconnectPeer').onclick=()=>{disconnect();$('modal').close()};
 }
 function open(){
  if(live){show();return}
  if(!modelSession.canPair()||typeof qrcode!=='function')return;
  run(start(true,encode(fresh(32)),modelSession.label()));
 }
 function join(){
  if(!fragment)return;
  const s=start(false,fragment);fragment=null;
  showStatus(s,'仅连接自己的电脑。请确认二维码由你刚刚生成。');
  $('stopPhone').insertAdjacentHTML('afterend','<button type="button" id="acceptPC" class="primary">连接电脑</button>');
  $('acceptPC').onclick=()=>{$('acceptPC').remove();showStatus(s,'正在配对…');run(s)};
 }
 function request(s,input,signal){
  return new Promise((resolve,reject)=>{
   if(signal.aborted||s!==live||!guest()||s.pending)return reject(new Error('连接不可用，请重新扫码。'));
   const id=s.last=(s.last||0)+1;
   const stop=()=>{
    try{send(s,{type:'cancel',id})}catch{}
    done(reject,new Error('已停止请求。'));
   };
   function done(fn,x){
    clearTimeout(timer);signal.removeEventListener('abort',stop);s.pending=null;fn(x);
   }
   const timer=setTimeout(stop,245000);
   s.pending={id,resolve:x=>done(resolve,x),reject:x=>done(reject,x)};
   signal.addEventListener('abort',stop,{once:true});expire(s);
   try{send(s,{type:'research',id,input})}catch{done(reject,new Error(error))}
  });
 }
 window.addEventListener('pagehide',()=>disconnect());
 return {hosting,paired,guest,name,join,open,show,disconnect,start:signal=>{
  const s=live;return (system,input)=>request(s,input,signal);
 }};
})();
