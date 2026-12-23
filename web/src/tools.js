const toolSet=new Map(Object.entries(DB.tools));
function toolButton(s,compact=false){
 if(!toolSet.has(s?.id))return '';
 return btn('tools',compact?'取数工具':'批量取数',s.id,compact?'small tools':'link tools','查看 '+s.name+' 的取数工具');
}
function toolDialog(id){
 const s=sourceMap.get(id),set=toolSet.get(id);
 if(!s||!set)return;
 const tested=set.options.some(c=>c.candidate_status==='公开样本已取回');
 const list=[...set.options].sort((a,b)=>Number(a.types.includes('仅供对照'))-Number(b.types.includes('仅供对照')));
 const cards=list.map((c,i)=>`<details class="option" ${!i?'open':''}><summary>${esc(c.name)}<small>${esc(c.kind)}</small></summary>
 <dl>${[['获取内容',c.operations],['适用范围',c.scope===c.operations?'':c.scope],['批量方式',c.batch],['授权',c.auth],['格式',c.output],['核验',c.candidate_status]].filter(([l,v])=>v).map(([l,v])=>`<dt>${l}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
 <div class="actions">${out(c.url,'打开说明','secondary')}${btn('copyUrl',icon('copy',15)+'复制链接',c.url,'ghost')}</div>
 </details>`).join('');
 showDialog('批量取数',`<section class="toolPage"><h3>${esc(s.name)}</h3>
 <p class="muted">${esc(set.checked)} · ${tested?'已取得公开样本':'依据工具文档整理，接口权限需单独确认'}</p>
 ${id==='ext-world-bank-wdi'?btn('batch',icon('download',16)+'选指标并下载 CSV','','primary batchOpen'):''}
 ${id==='geo-ghcn'?out('https://www.ncei.noaa.gov/data/global-historical-climatology-network-daily/access/CHM00059134.csv','下载厦门站逐日记录','primary batchOpen'):''}
 ${samplesById[id]?btn('openSet',icon('grid',16)+'选表并下载',id,'primary batchOpen'):''}
 ${recipeIds[id]?btn('recipe',icon('copy',16)+(S.view==='result'&&S.report?.sourceIds?.[0]===id&&recipe(S.report)?'复制当前取数参数':'查看批量调用示例'),id,'secondary batchOpen'):''}
 ${cards}</section>`,$('modal').open);
}
function toolMatch(id,type){
 return !type||toolSet.get(id)?.options.some(c=>type==='any'?!c.types.includes('仅供对照'):c.types.includes(type));
}
function batchDialog(){
 const r=S.view==='result'&&S.report?.kind==='world'?S.report:null;
 const ids=r?[r.keyX,r.keyY].filter(Boolean):['SP.DYN.LE00.IN','SP.DYN.TFRT.IN'];
 const locs=r&&!r.wide?(r.view==='dual'?r.where.slice(0,1):r.where):r?.wide?Object.keys(countryNames).filter(id=>id!=='WLD'):['CHN','JPN'];
 const checks=(rows,chosen,name)=>rows.map(([k,v])=>`<label><input type="checkbox" name="${name}" value="${esc(k)}" ${chosen.includes(k)?'checked':''}>${esc(v)}</label>`).join('');
 const years=seq(1960,2025).reverse().map(y=>[y,y]);
 showDialog('批量下载 · 世界发展指标',`<div class="batchPage">
 <div class="split"><b>经济体</b>${btn('markAll','全选 / 取消','geo','small')}</div>
 <input type="search" id="batchLocate" placeholder="筛选经济体或三位代码" autocomplete="off" aria-label="筛选经济体">
 <div class="checks" id="batchCountries">${checks(Object.entries(countryNames).sort((a,b)=>Number(locs.includes(b[0]))-Number(locs.includes(a[0]))||a[1].localeCompare(b[1],'zh-CN')),locs,'geo')}</div>
 <div class="split"><b>指标</b>${btn('markAll','全选 / 取消','series','small')}</div>
 <div class="checks">${checks(DB.measures.map(m=>[m.id,m.label]),ids,'series')}</div>
 <div class="row">${select('batchFrom',years,r?Math.min(2025,Math.max(1960,r.left)):2010,'批量开始年份')} 至 ${select('batchTo',years,r?Math.min(2025,Math.max(1960,r.right)):2025,'批量结束年份')}</div>
 <p class="muted">每个经济体每年一行，缺失值留空。含来源代码和单位。</p>
 <div class="split"><span id="batchCount" role="status"></span><div class="actions">${btn('batchRecipe','调用参数','','ghost')}${btn('batchCSV',icon('download',16)+'导出 CSV','','primary')}</div></div></div>`,$('modal').open);
 bindBatch();
}
function bindBatch(){
 $('batchLocate').oninput=e=>{
  const q=norm(e.target.value);
  for(const item of $('batchCountries').children){
   const id=item.firstElementChild.value;
   item.hidden=!norm([countryNames[id],DB.english[id],id].join(' ')).includes(q);
  }
 };
 $('detailBody').onchange=batchStatus;batchStatus();
}
function batchStatus(){
 const checked=name=>[...$('detailBody').querySelectorAll('input[name="'+name+'"]:checked')].map(c=>c.value);
 const countries=checked('geo'),metrics=checked('series'),start=+$('batchFrom').value,end=+$('batchTo').value;
 $('batchCount').textContent=end<start?'年份范围有误':countries.length+' 个经济体 · '+metrics.length+' 项指标';
 $('detailBody').querySelector('[data-act="batchRecipe"]').disabled=$('detailBody').querySelector('[data-act="batchCSV"]').disabled=!metrics.length||!countries.length||end<start;
 return {countries,metrics,start,end};
}
async function batchCSV(){
 const {countries,metrics,start,end}=batchStatus();if(!countries.length||!metrics.length||start>end)return;
 try{
  const w=(await loadSeries()).world, rows=[];
  for(const id of countries)for(let y=start;y<=end;y++)rows.push([countryNames[id],id,y,...metrics.map(k=>w.series[k]?.data[id]?.[y-w.start]??null)]);
  csvDownload('鹭问-WDI-'+start+'-'+end,['经济体','ISO3','年份',...metrics.map(k=>w.series[k].label+'（'+w.series[k].unit+'） '+k)],rows);
  if($('batchCount'))$('batchCount').textContent='已生成 '+rows.length.toLocaleString()+' 行';
 }catch{if($('batchCount'))$('batchCount').textContent='未能读取内置数据。'}
}

// Only emit public dataset selectors. Questions, pasted text and local files never enter these recipes.
function recipe(r){
 if(!r||r.kind==='table'||r.empty)return null;
 if(r.kind==='student')return {dataset:'student',course:r.course,feature:r.feature};
 const req={dataset:r.kind,start:Math.max(r.left,r.limits.start),end:Math.min(r.right,r.limits.end)};
 if(r.kind==='xiamen'){req.measure=r.cityKey;if(r.compare)req.compare=r.compare}
 if(r.kind==='weather'){
  req.mode=r.mode;
  if(r.cuts.length)req.threshold=r.cut;
 }
 if(r.kind==='world'){
  req.countries=r.wide?['ALL']:r.view==='dual'?r.where.slice(0,1):r.where;
  req.indicators=(r.view==='time'||r.view==='rank'?[r.keyX]:[r.keyX,r.keyY]).filter(Boolean);
 }
 return req;
}
const recipeIds={'ext-world-bank-wdi':{dataset:'world',countries:['CHN','JPN'],indicators:['SP.DYN.LE00.IN','SP.DYN.TFRT.IN'],start:2010,end:2024},'geo-ghcn':{dataset:'weather',mode:'warm',threshold:25,start:1981,end:2024},'geo-psmsl':{dataset:'sea',start:1954,end:2003},'tech-nasa':{dataset:'planet',start:2016,end:2025},'archive-art':{dataset:'museum',start:2016,end:2025},'xm-book':{dataset:'xiamen',measure:'pop',start:2010,end:2025},'xm-tour':{dataset:'xiamen',measure:'visits',start:2019,end:2025},'student-study':{dataset:'student',course:'mat',feature:'studytime'}};
function recipeFor(id){
 const r=S.view==='result'?S.report:null;
 return r?.sourceIds?.[0]===id&&recipe(r)||recipeIds[id];
}
function recipeDialog(req){
 if(!req)return;
 const {dataset,...args}=req;
 const active=JSON.stringify(req,null,2);
 const flags=Object.entries(args).map(([k,v])=>'--'+k+' '+(Array.isArray(v)?v.join(','):v));
 const cli='python -X utf8 scripts/catalog.py batch '+dataset+' '+flags.join(' ')+' --out result.csv';
 const python='from public_data import query_data, export\n\ntable = query_data(**'+active+')\nexport(table, "result.csv")';
 const snippets=[
  ['MCP','在已连接鹭问的客户端调用 luwen_batch，传入以下参数。返回 next_offset 时用它续取下一页。',active],
  ['Python API','将插件的 scripts 目录加入 Python 模块路径后运行。',python],
  ['命令行','在插件目录中运行。目标文件须为新文件。',cli]
 ];
 if(dataset==='world'&&!args.countries.includes('ALL')&&args.countries.length<=40&&args.indicators.length<=10){
  const url='https://api.worldbank.org/v2/country/'+args.countries.join(';')+'/indicator/'+args.indicators.join(';')+'?format=json&source=2&date='+args.start+':'+args.end+'&per_page=5000&page=1';
  snippets.push(['世界银行 API','访问官方接口会向世界银行发送所选地区、指标和年份。根据 pages 翻页。',url]);
 }
 const draw=i=>{
  const [label,note,code]=snippets[i];
  return `<div class="recipes"><div class="recipeTabs">${snippets.map(([label],k)=>btn('snippet',label,k,i===k?'active':'')).join('')}</div>
   <p class="muted">${esc(note)}</p><pre id="recipeText" tabindex="0">${esc(code)}</pre>
   <div class="actions">${btn('copyRecipe',icon('copy',16)+'复制','','primary')}${i===3?out(code,'打开接口','secondary'):''}</div></div>`;
 };
 showDialog('批量调用',draw(0),$('modal').open);
 const current=$('detailBody');
 current.onclick=e=>{
  const b=e.target.closest('[data-act="snippet"]');
  if(b)current.innerHTML=draw(+b.dataset.val);
 };
}
function batchFormRecipe(){
 const {countries,metrics,start,end}=batchStatus();
 const ids=countries.length===Object.keys(countryNames).length-1&&!countries.includes('WLD')?['ALL']:countries;
 if(countries.length&&metrics.length&&start<=end)recipeDialog({dataset:'world',countries:ids,indicators:metrics,start,end});
}


const samplesById={
 'xm-book':['厦门统计年鉴','厦门六区人口变化','分区人口、经济、教育等'],
 'xm-tour':['厦门游客接待量','厦门近几年的游客量','历年公报 · 2019–2025'],
 'student-study':['中学生学习与成绩','中学生每周学习越久，数学成绩就越好吗？','两门课 · 五种分组'],
 'geo-ghcn':['厦门气温与降水','厦门历年的降水量','日均气温、降水量和达标天数'],
 'geo-psmsl':['厦门相对海平面','厦门海平面从 1954 到 2003 年如何变化','年均水位 · 1954–2003'],
 'tech-nasa':['系外行星','1992 至 2025 年每年发现多少颗系外行星','按年份和发现方法统计'],
 'archive-art':['MoMA 馆藏','1929 至 2025 年 MoMA 每年新入藏多少作品','按入藏年份和类别统计']
};
function dataMenu(){
 const entry=(act,id,label,desc)=>btn(act,'<span>'+esc(label)+'<small>'+esc(desc)+'</small></span>'+icon('right'),id,'alt-row');
 showDialog('批量取数',`<div class="choice-list">
 ${entry('batch','','世界发展指标','按地区、指标和年份批量选择')}
 ${Object.entries(samplesById).map(([id,[label,q,desc]])=>entry('openSet',id,label,desc)).join('')}</div>`,$('modal').open);
}
function toolRequest(text){
 if(text.length>62)return;
 const q=norm(text).replace(/[?？。！!]/g,'');
 const generic=/^(?:我想|我要|帮我|查看|看看|找|找找|怎么|如何|直接|支持|有|全部|哪些|有没有|可以|想|能不能|给我|公开|下载|的|可以用|用|可用|有哪些|列出|调用|什么|相关|接口|批量|取数|数据|导出|工具|的工具|库|所有|方式|数据库|哪些库|能用|吗|呢|支持的|\s|api|mcp|sdk|cli|skill)+$/i;
 if(!generic.test(q))return;
 const method=q.match(/mcp|api|sdk|skill|cli/i);
 if(method)return method[0]==='skill'?'Skill':method[0].toUpperCase();
 if(/批量|取数|导出|接口|工具|下载所有/.test(q))return 'batch';
}
