// Isolate imported headers, selections and cell values from S, exports and follow-up context.
function sampleCodes(row){
 const proof=row.evidence;
 if(!proof||!proof.source||proof.status==='gap'||row.selected&&!proofFor(row,row.selected))return [];
 const codes=proof.code.replace(/^Artists\.csv · /,'').replace(/ = \d+$/,'').split(' + ');
 return codes.flatMap(code=>{
  const pv=code.match(/^PV1(MATH|READ|SCIE)–PV10\1$/);
  if(pv)return Array.from({length:10},(_,i)=>'PV'+(i+1)+pv[1]);
  if(code==='W_FSTURWT1–80')return Array.from({length:80},(_,i)=>'W_FSTURWT'+(i+1));
  return /^[a-z][a-z0-9_.]*$/i.test(code)?[code]:[];
 });
}
function checkSample(){
 if(!S.study)return;
 const fields=planFields();
 showDialog('核对我的表',`<section class="sampleCheck">
  <label class="samplePick">选择 CSV 或 TSV<input id="sampleFile" type="file" accept=".csv,.tsv"></label>
  <small>限 8 MB。只在本页核对，不发送给模型。</small>
  <p id="sampleStatus" role="status"></p><div id="sampleRows"></div></section>`);
 const file=$('sampleFile'),status=$('sampleStatus'),rows=$('sampleRows');
 let generation=0;
 $('modal').addEventListener('close',()=>{
  generation++;file.value='';rows.replaceChildren();status.textContent='';file.onchange=null;
 },{once:true});
 file.onchange=async()=>{
  const token=++generation;
  rows.replaceChildren();status.textContent='';
  if(!file.files.length)return;
  try{
   const data=await fileTable(file.files[0]);
   if(token!==generation||!rows.isConnected)return;
   renderSample(data,fields,rows,status);
  }catch(e){if(token===generation)status.textContent=e.message||'请检查表格。'}
 };
}
function renderSample({cols,rows},fields,node,status){
 const lower=cols.map(s=>s.toLowerCase());
 function find(code){
  const exact=cols.indexOf(code);
  if(exact!==-1)return exact;
  const k=code.toLowerCase();
  return lower.indexOf(k)===lower.lastIndexOf(k)?lower.indexOf(k):-1;
 }
 const marks=fields.map(row=>{
  const expect=sampleCodes(row);
  const byName=find(row.name);
  const raw=expect.map(find),unseen=expect.filter((_,i)=>raw[i]===-1);
  const full=raw.length>0&&!unseen.length;
  const options=[['','选择列'],...(full?[['all',expect.join(' + ')]]:[]),
   ...cols.flatMap((h,k)=>full&&raw.length===1&&raw[0]===k?[]:[[String(k),h]])];
  const current=full?'all':byName>=0?String(byName):'';
  const label=document.createElement('label');
  const absent=unseen.length&&raw.length>1?'缺 '+unseen.slice(0,3).join('、')+(unseen.length>3?' 等 '+unseen.length+' 列':''):'';
  label.innerHTML=`<span>${esc(row.name)}</span><select aria-label="${esc(row.name)}对应列"></select><small></small>`;
  const picker=label.querySelector('select');
  for(const [v,h] of options)picker.add(new Option(h,v));
  picker.value=current;
  picker.onchange=count;
  node.append(label);
  return {picker,info:label.querySelector('small'),raw,absent};
 });
 const hint=document.createElement('small');
 hint.textContent='按所选列统计非空行。特殊缺失码、单位和样本范围请另核。';
 node.append(hint);
 function count(){
  const used=new Set();
  let matched=0;
  const present=(r,ids)=>ids.every(i=>!missingValue(r[i]));
  for(const {picker,info,raw,absent} of marks){
   const v=picker.value;
   if(v===''){info.textContent=absent||'未匹配';continue}
   const ids=v==='all'?raw:[Number(v)];
   ids.forEach(i=>used.add(i));matched++;
   const valid=rows.reduce((n,r)=>n+Number(present(r,ids)),0);
   info.textContent=rows.length?valid+'/'+rows.length+' 行非空':'已匹配表头';
  }
  const columns=[...used];
  const n=rows.length&&matched?rows.reduce((sum,r)=>sum+Number(present(r,columns)),0):0;
  status.textContent='已选 '+matched+'/'+marks.length+' 项'+(!rows.length?' · 只有表头':matched?' · 所选列同时非空 '+n+'/'+rows.length+' 行':'');
 }
 count();
}
