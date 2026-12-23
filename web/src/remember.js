// Opt-in connections share one encrypted record in this browser origin. No questions or plans.
const savedModel=(()=>{
 const available=window.isSecureContext&&location.protocol!=='file:'&&!!globalThis.crypto?.subtle;
 const slot='connection',dbName='luwen.model.v1',limit=256*1024;
 const codec=new TextEncoder(),aad=codec.encode(dbName+'|'+location.origin);
 const version=record=>record?Array.from(record.iv||[]).join('.'):null;
 const transact=(action,value,expected)=>new Promise((resolve,reject)=>{
  let expired=false,conflict=false;
  const fail=()=>{expired=true;clearTimeout(timer);reject(new Error(conflict?'conflict':'本浏览器的设备存储不可用。'))};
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
    const table=tx.objectStore(slot),read=table.get('active');
    if(action!=='get')read.onsuccess=()=>{
     // A stale tab must not overwrite new connections or resurrect a forgotten key.
     if(version(read.result)!==expected){conflict=true;tx.abort();return}
     if(action==='put')table.put(value,'active');else table.delete('active');
    };
    tx.oncomplete=()=>{db.close();resolve(action==='get'?read.result:version(value))};
    tx.onabort=()=>{db.close();fail()};
   }catch{db.close();fail()}
  };
 });
 async function save(config,expected){
  if(!available)throw new Error('此页面不支持设备存储。');
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const bytes=codec.encode(JSON.stringify(config));
  try{
   if(bytes.length+16>limit)throw new Error('连接过多。');
   const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,bytes);
   return await transact('put',{key,iv,data},expected);
  }finally{bytes.fill(0)}
 }
 async function load(){
  if(!available)return null;
  const record=await transact('get');
  if(!record)return null;
  const {key,iv,data}=record;
  if(key?.extractable!==false||key.algorithm?.name!=='AES-GCM'||iv?.byteLength!==12||!data||data.byteLength>limit)throw new Error();
  const bytes=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad},key,data));
  try{return {value:JSON.parse(new TextDecoder().decode(bytes)),revision:version(record)}}finally{bytes.fill(0)}
 }
 return Object.freeze({available,save,load,forget:expected=>transact('delete',null,expected)});
})();
