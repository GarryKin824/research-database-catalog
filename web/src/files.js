function downloadFile(name,content,mime){
 const b=new Blob([content],{type:mime}),href=URL.createObjectURL(b),a=document.createElement('a');
 a.href=href;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),4000);
}
function csvCell(v){
 if(v===undefined||v===null)return '';
 if(typeof v==='number')return Number.isFinite(v)?String(v):'';
 let value=String(v).replaceAll('\0','');
 if(/^[\s\u200b\ufeff]*[=+\-@＝＋－＠]|^[\r\t\n]/.test(value))value="'"+value;
 return '"'+value.replace(/"/g,'""')+'"';
}
function csvDownload(title,keys,rows){
 downloadFile(title+'.csv','\ufeff'+[keys,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n','text/csv;charset=utf-8');
}
function splitRows(text,firstOnly=false){
 const raw=String(text).replace(/^\uFEFF/,'').replace(/[\r\n]+$/,'');
 if(!raw.trim()||raw.includes('\0'))throw new Error('请选择非空的 CSV 或 TSV 文本表格。');
 const head=raw.split(/\r?\n/,1)[0],sep=head.includes('\t')?'\t':head.includes(',')?',':head.includes('，')?'，':head.includes(';')?';':'\t';
 let rows=[],row=[],value='',quoted=false,closed=false;
 const cell=()=>{row.push(value.trim());value='';closed=false;if(row.length>300)throw new Error('请保留需要分析的 300 列以内。')};
 // A delimited record can be entirely missing; only skip physical blank lines.
 const add=()=>{const present=row.length||closed||value.trim();cell();if(present)rows.push(row);row=[];if(rows.length>100001||rows.length*rows[0]?.length>1800000)throw new Error('表格太大。请选择十万行、180 万单元格以内的样本。')};
 for(let i=0;i<raw.length;i++){
  const ch=raw[i];
  if(quoted){
   if(ch==='"'){if(raw[i+1]==='"'){i++;value+='"'}else{quoted=false;closed=true}}
   else value+=ch;
  }else if(ch===sep)cell();
  else if(ch==='\r'||ch==='\n'){
   add();if(firstOnly&&rows.length)break;
   if(ch==='\r'&&raw[i+1]==='\n')i++;
  }else if(ch==='"'&&!value){quoted=true}
  else if(closed&&ch.trim())throw new Error('引号结束后有多余字符，请检查表格格式。');
  else value+=ch;
 }
 if(quoted)throw new Error('引号没有闭合，请检查表格格式。');
 if(row.length||value||closed)add();
 if(!rows.length)throw new Error('没有可读的内容。');
 const cols=rows.shift();
 if(cols.some(x=>!x)||new Set(cols).size!==cols.length)throw new Error('列名不能为空或重复。');
 if(rows.some(r=>r.length!==cols.length))throw new Error('部分行的列数与表头不一致，请检查分隔符。');
 return {cols,rows};
}
const missingValue=v=>!v||/^(?:na|n\/a|null|nan|<na>|--|—|\.)$/i.test(v.trim());
function numeric(v){
 if(missingValue(v))return null;
 let n=v.trim();
 if(/^[+-]?\d{1,3}(,\d{3})+(?:\.\d+)?$/.test(n))n=n.replace(/,/g,'');
 if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?%?$/i.test(n))return null;
 const x=Number(n.replace(/%$/,''));return Number.isFinite(x)&&Math.abs(x)<1e90?x:null;
}
function yearOf(v){
 const m=String(v).match(/^((?:18|19|20|21)\d{2})(?:(?:[-/.年])(\d{1,2})(?:[-/.月](\d{1,2})日?|月)?|年|[- ]?Q[1-4])?$/i);
 if(!m)return null;
 const [,y,mo=1,d=1]=m,t=new Date(Date.UTC(+y,+mo-1,+d));
 return t.getUTCFullYear()===+y&&t.getUTCMonth()+1===+mo&&t.getUTCDate()===+d?+y:null;
}
function profileTable(f){
 const {cols,rows}=f;
 f.numeric=[];f.time=[];f.category=[];f.names=[];
 for(let i=0;i<cols.length;i++){
  const vals=rows.map(r=>r[i]).filter(v=>!missingValue(v));if(!vals.length)continue;
  if(/姓名|学号|手机号|证件|身份证|住址|账号|邮箱|电话|地址|联系方式|编号|匿名|手机号码|学籍号|编号|序号|代码|编码|电子邮件|phone|email|e-mail|student[_ ]?id|user[_ ]?id|\b(?:id|name|key|code)\b/i.test(cols[i])){f.names.push(i);continue}
  if(vals.filter(v=>valid(yearOf(v))).length>=.9*vals.length&&(/年|时间|日期|date|year|time/.test(norm(cols[i]))||vals.some(v=>v.length>4)))f.time.push(i);
  else if(vals.filter(v=>valid(numeric(v))).length>=.75*vals.length)f.numeric.push(i);
  else if(new Set(vals).size<=40&&!vals.some(v=>/@|1\d{10}|https?:\/\/|\d{15,}/.test(v)))f.category.push(i);
 }
 return f;
}
async function fileTable(file){
 if(!/\.(csv|tsv)$/i.test(file.name))throw new Error('支持 CSV 和 TSV 格式。可从电子表格导出 CSV 后再选择。');
 if(file.size>8*1024*1024)throw new Error('请将样本控制在 8 MB 以内。');
 const b=await file.arrayBuffer();let text;
 try{text=new TextDecoder('utf-8',{fatal:true}).decode(b)}catch{text=new TextDecoder('gb18030',{fatal:true}).decode(b)}
  return splitRows(text);
}
let fileJob=0;
async function readFile(file){
 if(!file)return;
 const job=++fileJob,version=S.version;
 try{
  const data=await fileTable(file);
  if(job!==fileJob||version!==S.version||S.view!=='home')return;
  useTable(data);
 }catch(e){if(version===S.version)notice(e.message||'未能读取表格。')}
}
function useTable(f){
 if(!f.rows.length){
  S.input=f.cols.join('，');$('q').value=S.input;$('q').focus();fitInput();notice('已读取表头，可以直接开始。');return;
 }
 S.file=profileTable(f);notice('');attachment();$('suggest').hidden=true;
 $('q').placeholder='想用这份表格研究什么？也可以直接开始';$('q').focus();
}
function localReport(a,o){
 const f=S.file,{cols,rows}=f,indices=cols.map((cn,i)=>[i,a.query.indexOf(norm(cn))]).filter(x=>x[1]>=0).sort((a,b)=>a[1]-b[1]).map(x=>x[0]);
 const ordered=[...new Set([...indices.filter(i=>f.numeric.includes(i)),...f.numeric])];
 const style=o.calc??(f.time.length&&(!/关系|相关|一起|越.*越|影响/.test(a.query)||ordered.length<2)?'trend':f.category.length&&(/分组|不同|差异|比较.*组/.test(a.query)||ordered.length<2)?'group':ordered.length>=2?'corr':'describe');
 const xi=o.cx??(style==='trend'?f.time[0]:style==='group'?f.category[0]:ordered[0]);
 const yi=o.cy??(style==='corr'?ordered.find(i=>i!==xi):ordered[0]);
 const r={kind:'table',style,xi,yi,empty:false,name:'表格分析',unit:'',sourceIds:[],refs:[],url:'',owner:'本页表格',shape:'line',points:[],keys:[],rows:[],labels:[],note:[],left:'',right:'',message:'',foot:''};
 if(!f.numeric.length)return {...r,empty:true,head:'没有可分析的数值列。',message:'请检查数值格式。编号、姓名和联系方式不参与统计。'};
 if(style==='trend'||style==='group'){
  const group=new Map();
  for(const row of rows){
   const k=style==='trend'?yearOf(row[xi]):row[xi],v=numeric(row[yi]);
   if(!valid(v)||k===null||(!valid(k)&&missingValue(k)))continue;
   if(!group.has(k))group.set(k,[]);group.get(k).push(v);
  }
  r.rows=[...group].map(([k,vals])=>[k,mean(vals),vals.length]).sort((a,b)=>style==='trend'?a[0]-b[0]:b[1]-a[1]);
  if(!r.rows.length)return {...r,empty:true,head:'选中的两列没有可配对数据。'};
  r.shape=style==='trend'?'line':'bars';
  r.name=cols[yi]+' · '+(style==='trend'?'年度平均值':'分组平均值');
  r.keys=[style==='trend'?'年份':cols[xi],cols[yi]+'均值','有效行数'];r.labels=[cols[yi]];
  r.points=r.rows.slice(0,style==='trend'?500:12).map(r=>r.slice(0,2));
  if(style==='trend'){
   r.left=r.points[0][0];r.right=r.points.at(-1)[0];const byKey=new Map(r.points);
   r.points=seq(r.left,r.right).map(y=>[y,byKey.get(y)??null]);
   summarizeTrend(r);
  }else{
   r.head=`${escLabel(cols[yi])}均值最高的是“${r.rows[0][0]}”组，为 ${fmt(r.rows[0][1])}。`;
   r.message='共有 '+group.size+' 组。'+(r.rows.length>12?'图中显示前 12 组。':'');
  }
  r.foot='按行等权平均，空白和无效值不参与计算。';
  r.note.push(`计入 ${sum(r.rows.map(x=>x[2]))} / ${rows.length} 行。`);
 }else if(style==='corr'){
  const pairs=rows.map(row=>[numeric(row[xi]),numeric(row[yi])]).filter(x=>x.every(valid));
  if(!pairs.length)return {...r,empty:true,head:'没有可配对的有效数值。'};
  r.name=cols[xi]+'与'+cols[yi];r.head=assocText(pairs);r.message='相关系数使用所有完整数据对，不能直接说明因果。';
  r.keys=['序号',cols[xi],cols[yi]];r.rows=pairs.map((pair,i)=>[i+1,...pair]);
  r.labels=[cols[xi],cols[yi]];r.shape='scatter';r.xUnit=r.yUnit='原单位';
  const step=Math.ceil(pairs.length/1400);
  r.points=r.rows.filter((_,i)=>i%step===0);if(step>1)r.note.push('散点图等距抽取 '+r.points.length+' 条，数据表保留全部有效配对。');
  if(pairs.length<rows.length)r.note.push('排除 '+(rows.length-pairs.length)+' 行缺失或无效值。');
 }else{
  const vals=rows.map(row=>numeric(row[yi])).filter(valid).sort((a,b)=>a-b);
  if(!vals.length)return {...r,empty:true,head:'该列没有可用数值。'};
  const n=vals.length,m=(vals[Math.floor((n-1)/2)]+vals[Math.floor(n/2)])/2;
  r.name=cols[yi]+' · 数值概览';r.shape='bars';r.keys=['统计量','值'];r.labels=[cols[yi]];
  r.head=`平均值 ${fmt(mean(vals),3)}，中位数 ${fmt(m,3)}。`;r.message=`${rows.length} 行中有 ${n} 个有效数值。`;
  r.points=r.rows=[['最小值',vals[0]],['中位数',m],['平均值',mean(vals)],['最大值',vals.at(-1)]];
 }
 return r;
}
function escLabel(s){return String(s)}
function fileControls(r){
 const f=S.file;if(!f?.numeric?.length)return '';
 const list=ids=>ids.map(i=>[i,f.cols[i]]);
 const options=[['describe','概览'],...(f.time.length?[['trend','按年比较']]:[]),...(f.category.length?[['group','分组比较']]:[]),...(f.numeric.length>1?[['corr','相关性']]:[])];
 const xs=r.style==='trend'?f.time:r.style==='group'?f.category:f.numeric;
 return `<div class="controls">${select('calc',options,r.style,'分析方式')}${r.style==='describe'?'':select('cx',list(xs),r.xi,'第一列')}${select('cy',list(f.numeric.filter(i=>r.style!=='corr'||i!==r.xi)),r.yi,'数值列')}</div>`;
}
