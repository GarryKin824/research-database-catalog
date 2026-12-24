// Isolate imported headers, selections and cell values from S, exports and follow-up context.
function sampleCodes(row){
 const proof=row.evidence;
 if(!proof?.code||!proof.source||['gap','choose'].includes(proof.status)||row.selected&&!proofFor(row,row.selected))return [];
 if(proof.columns)return proof.columns.map(c=>c.code);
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
function sampleCell(value,rule){
 let v=value.trim();
 if(missingValue(v))return 0;
 let n;
 if(rule.numeric){
  if(!/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(v)||!Number.isFinite(n=Number(v)))return 2;
  if(Number.isInteger(n)&&Math.abs(n)<1e16)v=String(n);
 }
 if(rule.missing?.includes(v))return 1;
 if(rule.values&&!rule.values.includes(v)||rule.numeric&&(n<rule.min||n>rule.max))return 2;
 return 3;
}
function sampleRules(row){
 const cols=row.evidence?.columns;
 return sampleCodes(row).map(k=>cols?.find(c=>c.code===k)||{code:k});
}
function sampleMatcher(cols){
 const canon=v=>v.normalize('NFKC').trim().toLowerCase();
 const names=cols.map(canon);
 if(new Set(names).size!==names.length)throw new Error('忽略大小写和全角符号后出现重复列名。');
 return ({code,aliases=[]})=>{
  const at=names.indexOf(canon(code));
  if(at>=0)return at;
  const alternatives=aliases.map(h=>names.indexOf(canon(h))).filter(i=>i>=0);
  return alternatives.length===1?alternatives[0]:-1;
 };
}
function sampleStats(rows,items){
 const joint=new Uint8Array(rows.length).fill(3);
 const fields=items.map(({ids,rules})=>{
  const counts=[0,0,0,0];
  rows.forEach((r,j)=>{
   let level=3;
   for(let k=0;k<ids.length&&level;k++)level=Math.min(level,sampleCell(r[ids[k]],rules[k]));
   counts[level]++;
   joint[j]=Math.min(joint[j],level);
  });
  const [empty,sentinel,invalid,valid]=counts;
  return {empty,sentinel,invalid,valid};
 });
 return {fields,nonempty:joint.reduce((n,x)=>n+Number(x>0),0),valid:joint.reduce((n,x)=>n+Number(x===3),0)};
}
function renderSample({cols,rows},fields,node,status){
 const find=sampleMatcher(cols);
 const marks=fields.map(row=>{
  const rules=sampleRules(row),expect=rules.map(c=>c.code);
  const byName=expect.length?-1:find({code:row.name});
  const raw=rules.map(find),unseen=expect.filter((_,i)=>raw[i]===-1);
  const full=raw.length>0&&!unseen.length;
  const options=[['','选择列'],...(full?[['all',expect.join(' + ')]]:[]),
   ...cols.flatMap((h,k)=>full&&raw.length===1&&raw[0]===k?[]:[[String(k),h]])];
  const current=full?'all':byName>=0?String(byName):'';
  const label=document.createElement('label');
  const absent=unseen.length?'缺 '+unseen.slice(0,3).join('、')+(unseen.length>3?' 等 '+unseen.length+' 列':''):'';
  label.innerHTML=`<span>${esc(row.name)}</span><select aria-label="${esc(row.name)}对应列"></select><small></small>`;
  const picker=label.querySelector('select');
  for(const [v,h] of options)picker.add(new Option(h,v));
  picker.value=current;
  picker.onchange=count;
  node.append(label);
  return {picker,info:label.querySelector('small'),raw,rules,absent};
 });
 const hint=document.createElement('small');
 hint.textContent='已知原始列按代码本检查。手动指定或没有规则的列只查非空。';
 node.append(hint);
 function count(){
  const items=[];
  for(const {picker,info,raw,rules,absent} of marks){
   const v=picker.value;
   if(v===''){info.textContent=absent||'未匹配';continue}
   items.push(v==='all'?{info,ids:raw,rules}:{info,ids:[Number(v)],rules:[{}]});
  }
  const stats=sampleStats(rows,items);
  stats.fields.forEach(({valid,empty,sentinel,invalid},i)=>{
   const {info,rules}=items[i],checked=rules.some(r=>r.numeric||r.values||r.missing);
   info.textContent=rows.length?[valid+'/'+rows.length+(checked?' 行通过':' 行非空'),empty?'空值 '+empty:'',
    sentinel?'缺失码 '+sentinel:'',invalid?'异常 '+invalid:''].filter(Boolean).join(' · '):'已匹配表头';
  });
  const matched=items.length;
  status.textContent='已选 '+matched+'/'+marks.length+' 项'+(!rows.length?' · 只有表头':matched?' · 所选列同时非空 '+stats.nonempty+'/'+rows.length+' 行'+
   (stats.nonempty!==stats.valid?' · 通过检查 '+stats.valid+' 行':''):'');
 }
 count();
}
