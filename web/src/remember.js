// Opt-in, origin-local storage for one connection. Code running as this origin can
// use it, so this feature is intended for private browser profiles only.
const savedModel=(()=>{
 const available=window.isSecureContext&&location.protocol!=='file:'&&!!globalThis.crypto?.subtle;
 const slot='connection',dbName='luwen.model.v1';
 const codec=new TextEncoder(),aad=codec.encode(dbName+'|'+location.origin);
 const transact=(action,value)=>new Promise((resolve,reject)=>{
  let expired=false;
  const fail=()=>{expired=true;clearTimeout(timer);reject(new Error('本浏览器的设备存储不可用。'))};
  const timer=setTimeout(fail,4500);
  let open;
  try{open=indexedDB.open(dbName,1)}catch{fail();return}
  open.onblocked=open.onerror=fail;
  open.onupgradeneeded=()=>{if(expired){open.transaction.abort();return}open.result.createObjectStore(slot)};
  open.onsuccess=()=>{
   const db=open.result;
   if(expired){db.close();return}
   clearTimeout(timer);
   try{
    const tx=db.transaction(slot,action==='get'?'readonly':'readwrite');
    const table=tx.objectStore(slot);
    const req=action==='put'?table.put(value,'active'):table[action]('active');
    tx.oncomplete=()=>{db.close();resolve(req.result)};
    tx.onabort=()=>{db.close();fail()};
   }catch{db.close();fail()}
  };
 });
 async function save(config){
  if(!available)throw new Error('此页面不支持设备存储。');
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const bytes=codec.encode(JSON.stringify(config));
  try{
   const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,bytes);
   await transact('put',{key,iv,data});
  }finally{bytes.fill(0)}
 }
 async function load(){
  if(!available)return null;
  const record=await transact('get');
  if(!record)return null;
  const {key,iv,data}=record;
  if(key?.extractable!==false||key.algorithm?.name!=='AES-GCM'||iv?.byteLength!==12||!data||data.byteLength>10000)throw new Error();
  const bytes=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad},key,data));
  try{return JSON.parse(new TextDecoder().decode(bytes))}finally{bytes.fill(0)}
 }
 return Object.freeze({available,save,load,forget:()=>transact('delete')});
})();
