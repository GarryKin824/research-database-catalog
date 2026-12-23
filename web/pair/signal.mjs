// One-time exchange of encrypted WebRTC descriptions. Never a model proxy.
// The client keeps the invitation key in the URL fragment, not in this API.
const publicOrigin='https://luwen.unitedape.chatgpt.site';
const desktopOrigin='http://127.0.0.1:19217';
const identifier=/^[A-Za-z0-9_-]{43}$/;
const ciphertext=/^[A-Za-z0-9_-]{60,12288}$/;
export async function signal(request,db){
 const h=request.headers;
 const origin=h.get('Origin');
 const headers={'cache-control':'no-store','vary':'Origin','content-type':'text/plain','x-content-type-options':'nosniff'};
 const done=(n,data=null)=>new Response(data,{status:n,headers});
 if(![desktopOrigin,publicOrigin].includes(origin))return done(403);
 headers['access-control-allow-origin']=origin;
 if(request.method==='OPTIONS'){
  headers['access-control-allow-methods']='POST';
  headers['access-control-allow-headers']='content-type';
  headers['access-control-max-age']='300';
  return done(204);
 }
 if(request.method!=='POST'||h.has('authorization')||!/^application\/json(?:;|$)/i.test(h.get('content-type')||''))return done(400);
 if(!request.body||Number(h.get('content-length'))>12500)return done(413);
 let packet;
 try{
  const stream=request.body.getReader(),bytes=new Uint8Array(12500);
  let n=0;
  while(true){
   const {done:finished,value}=await stream.read();
   if(finished)break;
   if(n+value.length>bytes.length){await stream.cancel();return done(413)}
   bytes.set(value,n);n+=value.length;
  }
  packet=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,n)));
 }catch{return done(400)}
 if(!packet||!identifier.test(String(packet.id))||typeof packet.id!=='string'||
  Object.keys(packet).some(k=>k!=='id'&&k!=='box'))return done(400);
 const {id,box}=packet;
 const now=Math.floor(Date.now()/1000);
 try{
  if(box!==undefined){
   if(typeof box!=='string'||!ciphertext.test(box))return done(400);
   const result=await db.batch([
    db.prepare('DELETE FROM peer_handshake WHERE expires<=?').bind(now),
    db.prepare('INSERT OR IGNORE INTO peer_handshake (id,box,expires) SELECT ?,?,? WHERE (SELECT COUNT(*) FROM peer_handshake)<256').bind(id,box,now+120)
   ]);
   return done(result[1].meta.changes?201:409);
  }
  // Concurrent readers must never receive the same offer or answer twice.
  const row=await db.prepare('DELETE FROM peer_handshake WHERE id=? RETURNING box,expires').bind(id).first();
  return row&&row.expires>now?done(200,row.box):done(204);
 }catch{return done(503)}
}
