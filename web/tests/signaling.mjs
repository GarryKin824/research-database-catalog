// Exercise the actual migration and SQLite statements with no external requests.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { signal } from '../pair/signal.mjs';
const sql=new DatabaseSync(':memory:');
sql.exec(await readFile(new URL('../pair/0000_pair.sql',import.meta.url),'utf8'));
const db={
 prepare(text){const statement=sql.prepare(text);return {
   bind(...args){return {first:()=>statement.get(...args),execute:()=>({meta:statement.run(...args)})}}
 }},
 batch(items){return items.map(e=>e.execute())}
};
const origin='https://luwen.unitedape.chatgpt.site',pc='http://127.0.0.1:19217';
const run=(body,from=pc,method='POST',extra={})=>signal(new Request(origin+'/api/phone',{
 method,headers:{Origin:from,'Content-Type':'application/json',...extra},body:body?JSON.stringify(body):undefined
}),db);
const id='p'.repeat(43),box='c'.repeat(1800),msg={id,box};
const preflight=await run(null,pc,'OPTIONS');
assert.equal(preflight.status,204);
assert.equal(preflight.headers.get('access-control-allow-origin'),pc);
assert.equal((await run(msg,'https://other.example')).status,403);
assert.equal((await run(msg,'http://127.0.0.1:19218')).status,403);
assert.equal((await run(msg,pc,'POST',{Authorization:'Bearer test-value'})).status,400);
assert.equal((await run({...msg,prompt:'unwanted'})).status,400);
assert.equal((await run({...msg,box:'sdp: local example'})).status,400);
assert.equal((await run({...msg,box:'x'.repeat(14000)})).status,413);
assert.equal((await run(msg)).status,201);
assert.equal((await run(msg)).status,409);
const receives=await Promise.all([run({id},origin),run({id},origin)]);
assert.deepEqual(receives.map(x=>x.status).sort(),[200,204]);
assert.equal(await receives.find(x=>x.status===200).text(),box);
assert.equal((await run(msg)).status,201);
sql.exec('UPDATE peer_handshake SET expires=1');
assert.equal((await run({id})).status,204);
for(let k=0;k<256;k++)assert.equal((await run({id:String(k).padStart(43,'a'),box})).status,201);
assert.equal((await run(msg)).status,409);
sql.exec('UPDATE peer_handshake SET expires=1');
assert.equal((await run(msg)).status,201);
assert.equal(sql.prepare('SELECT COUNT(*) n FROM peer_handshake').get().n,1);
sql.close();
console.log('Pairing SQL, origin, size, expiry, capacity and single-use checks passed');
