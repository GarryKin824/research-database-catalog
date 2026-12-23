const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(act,label,val='',cls='',title='')=>`<button type="button" data-act="${act}" data-val="${esc(val)}" class="${cls}"${title?' title="'+esc(title)+'" aria-label="'+esc(title)+'"':''}>${label}</button>`;
const out=(url,label,cls='')=>`<a href="${esc(url)}" rel="noopener noreferrer" target="_blank" class="${cls}">${esc(label)}${icon('out',15)}</a>`;
const select=(id,pairs,val,label,cls='')=>`<select class="${cls}" title="${esc(label)}" aria-label="${esc(label)}" id="${id}">${pairs.map(([v,t])=>`<option value="${esc(v)}" ${String(val)===String(v)?'selected':''}>${esc(t)}</option>`).join('')}</select>`;
const split=(main,extra='')=>`<div class="split">${main}${extra}</div>`;
const seq=(min,max)=>Array.from({length:Math.max(0,max-min+1)},(_,i)=>min+i);
const saveKey='luwen.catalog.favorites';
function loadStars(){try{return new Set(JSON.parse(localStorage.getItem(saveKey)||'[]').filter(v=>sourceMap.has(v)))}catch{return new Set()}}
const S={view:'home',batch:0,saved:loadStars(),q:'',input:'',file:null,active:null,report:null,opts:{},qdb:'',filter:'',tool:'',subject:'',limit:18,only:false,version:0,history:[],backup:null,exclude:new Set(),selection:{},sheet:[],study:null,thread:null,researchJob:null,pending:null};
let timer;
function toast(v){clearTimeout(timer);$('toast').textContent=v;$('toast').classList.add('show');timer=setTimeout(()=>$('toast').classList.remove('show'),2500)}
function notice(v){if($('inlineErr'))$('inlineErr').textContent=v;else toast(v)}
function nav(){
 $('nav').innerHTML=(S.view==='finder'||S.view==='saved'?btn('home',icon('pen',17)+'提问'):'')+
 btn('finder',icon('books',17)+'数据库导航','',S.view==='finder'?'active':'')+btn('saved',icon('bookmark',17)+'收藏'+(S.saved.size?`<span class="count">${S.saved.size}</span>`:''),'',S.view==='saved'?'active':'');
}
const ideas=[
 ['厦门岛内和岛外，哪里的人口增长更快？','一个国家越富裕，生育率就越低吗？','中学生每周学习越久，数学成绩就越好吗？'],
 ['厦门的夏天是不是越来越长了？','天文学家现在主要靠什么方法发现系外行星？','怎么用老照片研究鼓浪屿的建筑变迁？'],
 ['近十年，MoMA 收藏得最多的是哪类作品？','在中国，互联网普及率和城镇化率变化有多快？','社交媒体用得越多，人越孤独吗？'],
 ['中国和日本的预期寿命差距缩小了吗？','2025 年厦门哪个月雨下得最多？','大学生睡得越晚，学习成绩就越差吗？'],
 ['厦门海平面在 1960 到 2000 年间变了多少？','哪些国家的女性和男性预期寿命相差最大？','学校里的绿地能缓解热岛效应吗？']
];
function samples(){
 if(!$('samples'))return;
 $('samples').innerHTML=ideas[S.batch].map((q,i)=>btn('sample',icon('out',16)+esc(q)+`<span class="go">${icon('arrow',16)}</span>`,i)).join('');
}
function attachment(){
 if(!$('attachments'))return;
 $('attachments').innerHTML= S.file?icon('grid')+`<span class="fileinfo">${S.file.rows.length.toLocaleString()} 行 · ${S.file.cols.length} 列</span>`+btn('detach',icon('close',16),'','square','移除这份表格'):
 btn('attach',icon('attach',18)+'添加资料','','ghost')+
 `<div class="attach-menu" id="attachMenu" hidden>${btn('choose',icon('grid')+'选择 CSV 或 TSV 表格')}${btn('paste',icon('paper')+'粘贴论文或表头')}</div><input id="file" type="file" hidden accept=".csv,.tsv,text/csv,text/tab-separated-values">`;
 const slot=document.querySelector('.bar [data-model-slot]');
 if(slot){slot.hidden=!!S.file;slot.closest('.bar').classList.toggle('withFile',!!S.file)}
 if($('file'))$('file').onchange=()=>readFile($('file').files[0]);
}
function composer(){
 return `<form id="ask" class="compose">
 <textarea rows="2" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="12000" id="q" aria-label="研究问题" placeholder="${S.file?'想用这份表格研究什么？':'写下你的想法，或粘贴一段论文…'}">${esc(S.input)}</textarea>
 <div class="bar"><div class="attach-holder" id="attachments"></div><div data-model-slot>${modelSession.badge()}</div><button type="submit" class="primary submit">开始研究${icon('arrow',19)}</button></div></form><p id="inlineErr" role="alert"></p>`;
}
function fitInput(){
 const t=$('q');if(!t)return;t.style.height='auto';t.style.height=Math.min(238,t.scrollHeight+1)+'px';
}
function bindComposer(){
 attachment();modelSession.update();
 $('ask').onsubmit=e=>{e.preventDefault();ask($('q').value)};
 $('q').oninput=()=>{S.input=$('q').value;fitInput();notice('')};
 $('q').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229&&!e.shiftKey&&!(matchMedia('(pointer:coarse)').matches&&!e.ctrlKey)){e.preventDefault();$('ask').requestSubmit()}};
 $('ask').ondragover=e=>{e.preventDefault();$('ask').classList.add('drag')};
 $('ask').ondragleave=()=>$('ask')?.classList.remove('drag');
 $('ask').ondrop=e=>{e.preventDefault();$('ask').classList.remove('drag');readFile(e.dataTransfer.files[0])};
 fitInput();
}
function setPage(name,html,top=true){
 modelSession.closePicker();
 S.view=name;nav();$('app').innerHTML=html;document.body.dataset.view=name;
 if(top)scrollTo(0,0);
}
function home(edit=false){
 cancelModel();S.pending=null;S.version++;
 if(!edit){S.thread=null;S.study=null;S.guide=null;S.input='';S.q='';S.active=null;S.file=null;S.report=null;S.history=[];S.backup=null;S.selection={};S.exclude.clear();S.only=false}
 setPage('home',`<div class="landing"><div class="scene">${$('campus').innerHTML}</div><h1>你想研究什么？</h1>${composer()}
 <section class="suggest" id="suggest" ${S.file?'hidden':''}><div class="strip"><h2>试试这些问题</h2>${btn('shuffle',icon('refresh',14)+'换一组','','small')}</div><div class="suggestions" id="samples"></div></section></div>`);
 bindComposer();samples();
 if(edit){$('q').focus();$('q').setSelectionRange($('q').value.length,$('q').value.length)}
}


function starButton(id){
 const on=S.saved.has(id);
 return btn('star',icon('bookmark',18),id,'square star'+(on?' on':''),on?'取消收藏':'收藏来源');
}
function showDialog(title,body,stack=false){
 const dialog=$('modal');
 if(stack&&dialog.open)S.sheet.push({title:$('modalTitle').textContent,body:$('detailBody'),top:$('detailBody').scrollTop});
 else S.sheet=[];
 $('sheet').innerHTML=`<div class="dialog-head">${S.sheet.length?btn('backSheet',icon('back'),'','square','返回'):''}<h2 id="modalTitle">${esc(title)}</h2>${btn('dismiss',icon('close'),'','square','关闭')}</div><div id="detailBody">${body}</div>`;
 if(!dialog.open)dialog.showModal();
}
function returnSheet(){
 const item=S.sheet.pop();if(!item)return;
 const left=[...S.sheet];showDialog(item.title,'');$('detailBody').replaceWith(item.body);S.sheet=left;
 if(left.length)$('modalTitle').insertAdjacentHTML('beforebegin',btn('backSheet',icon('back'),'','square','返回'));
 $('detailBody').scrollTop=item.top;
}
function statusOf(s){
 if(expired(s))return '试用期已过';
 if(s.until)return '试用至 '+s.until;
 if(s.status==='试用')return '馆方试用';
 if(s.kind==='馆藏')return '厦大馆藏';
 return s.kind==='访问待核'?'访问条件见原站':s.kind==='公开'?'公开入口':s.kind;
}
function sLink(s,mini=false){
 return out(s.direct||s.url,s.direct?'直达':s.kind==='馆藏'?'馆方入口':'访问',mini?'jump':'jump secondary');
}
function infoSource(id){
 const s=sourceMap.get(id);if(!s)return;
 const refs=[...DB.concepts,...fieldPaths].filter(t=>t.sources.includes(id));
 const tag=s.full||s.name;
 const description=s.kind==='馆藏'?[s.scope,s.subject].filter(Boolean).join(' · '):s.scope;
 showDialog(s.name,`<section class="info-block">
 <div class="detail-action">${sLink(s)}${toolButton(s)}${s.direct?out(s.url,'图书馆说明'):''}${starButton(s.id)}</div>
 <p>${esc(statusOf(s))}${s.access?.length?'　'+esc(s.access.join(' / ')):''}</p>
 ${s.full?'<p>'+esc(tag)+'</p>':''}<p>${esc(description)}</p>
 ${(s.notes||[]).map(([txt,url])=>`<p class="warn">${esc(txt)} ${out(url,'出处')}</p>`).join('')}
 ${refs.length?'<h3>可查内容</h3><p>'+refs.slice(0,12).map(t=>esc(t.label)).join('、')+'</p>':''}
 ${s.kind==='馆藏'?`<small>馆藏目录更新于 ${DB.date}。具体可访问内容以图书馆和平台授权为准。</small>`:''}
 </section>`,$('modal').open);
}
function sourceLine(s,withDetail=true){
 return `<div class="srcrow"><div class="srcname">${btn('source',esc(s.name),s.id,'text-source')}${withDetail?`<div>${esc(s.scope||s.subject)}</div>`:''}</div><span class="access${s.until?' trial':''}">${esc(statusOf(s))}</span><div class="srcops">${toolButton(s)}${sLink(s,true)}${starButton(s.id)}</div></div>`;
}
function sourceList(list,more=''){
 return list.length?`<div class="sourceList">${list.map(s=>sourceLine(s)).join('')}</div>${more}`:'';
}
function finder(stars=false,keep=false){
 if(!keep){S.qdb='';S.tool='';S.subject='';S.filter='';S.limit=18}
 const fields=[['','全部学科'],...[...new Set(DB.concepts.map(t=>t.subject))].map(k=>[k,k])];
 setPage(stars?'saved':'finder',`<div class="catalog">
 ${S.active?btn('resume',icon('back',15)+'返回研究','','small'):''}
 <div class="split"><h1>${stars?'收藏':'数据库导航'}</h1>${stars?'':btn('dataMenu',icon('download',16)+'批量取数','','secondary')}</div>
 <div class="db-tools"><label class="field-search">${icon('search',20)}<input id="searchDB" aria-label="查找数据库" type="search" value="${esc(S.qdb)}" placeholder="${stars?'搜索收藏':'搜索厦大馆藏和外部来源'}" autocomplete="off" maxlength="140"></label>
 ${select('filterDB',[['','访问方式'],['campus','仅厦大馆藏'],['public','公开入口'],['apply','需注册或申请'],['trial','试用中']],S.filter,'访问方式')}
 ${select('subjectDB',fields,S.subject,'学科')}
 ${select('toolDB',[['','取数方式'],['any','所有取数工具'],...['MCP','API','SDK','CLI','Skill','导出工具'].map(t=>[t,t])],S.tool,'取数方式')}</div>
 <div id="dbResults"></div></div>`);
 for(const [id,attr,ev] of [['searchDB','qdb','input'],['filterDB','filter','change'],['subjectDB','subject','change'],['toolDB','tool','change']])$(id).addEventListener(ev,e=>{S[attr]=e.target.value;S.limit=18;listDB()});
 listDB();if(!stars)$('searchDB').focus({preventScroll:true});
}
const fieldPatterns={'经济金融':/经济|管理|金融|统计|经贸/,'社会与教育':/社会|教育|心理|人口/,'计算与数学':/计算|机器学习|信息科学|数学|统计学|程序|计算机/,'海洋与生态':/海洋|海水|生物|生态|海平面|潮汐/,'地球与环境':/天文|地球|环境|气象|气候|地理|遥感/,'工程与材料':/工程|工学|材料|工业|化学|物理/,'法律与政策':/法学|法律|司法|政治|政策/,'健康与人口':/医学|药学|卫生|健康|人口/,'历史与地方':/考古|历史|档案|地方志|古籍|方志|校史/,'文学与传播':/文学|人文|新闻|语言|传播|报纸/,'艺术与设计':/艺术|设计|建筑|美术|音乐|电影|图片/,'学术文献':/论文|文献|期刊|引用|期刊索引/};
function listDB(){
 const saved=S.view==='saved',q=S.qdb.trim();
 // The directory is campus-only by default. Searches, explicit access/tool
 // filters, and saved items use the full index independently of that default.
 const browseCampus=!saved&&!q&&!S.filter&&!S.tool;
 const access=browseCampus?'campus':S.filter;
 let sources=sourceSearch(q,access).filter(s=>toolMatch(s.id,S.tool));
 if(saved)sources=sources.filter(s=>S.saved.has(s.id));
 if(S.subject){
  const ids=new Set(DB.concepts.filter(t=>t.subject===S.subject).flatMap(t=>t.sources));
  if(S.subject==='经济金融')for(const t of fieldPaths)for(const id of t.sources)ids.add(id);
  sources=sources.filter(s=>ids.has(s.id)||fieldPatterns[S.subject]?.test([s.scope,s.subject,s.name].join(' ')));
 }
 if(!q&&!saved){
  const preferred=['13543612','13543632','14647405','13543162','14688595','13542762'];
  const order=id=>preferred.includes(id)?preferred.indexOf(id):100;
  sources=sources.sort((a,b)=>order(a.id)-order(b.id));
 }
 const n=sources.length;
 const scope=saved?'':access==='campus'?'厦大馆藏 · ':!access?'全部来源 · ':'';
 $('dbResults').innerHTML=`<div class="dbcount" role="status">${scope}${n} 项 ${q||S.filter||S.subject||S.tool?btn('resetDB','重置筛选','','small'):''}</div>`+
 (n?sourceList(sources.slice(0,S.limit),n>S.limit?btn('loadMore','显示更多'+icon('down',16),'','loadmore secondary'):''):`<div class="empty">${saved&&!S.saved.size?'暂时没有收藏。':'没有匹配的数据库，试试简称或去掉筛选。'} ${btn(saved&&!S.saved.size?'finder':'home',saved&&!S.saved.size?'浏览数据库':'直接提问','','link')}</div>`);
}
function annualControls(r){
 if(r.hideTime)return "";
 if(r.wide){
  const years=r.periods.slice().reverse();
  if(r.year&&!years.includes(r.year))years.unshift(r.year);
  return select('year',years.map(y=>[y,y+' 年']),r.year,'年份');
 }
 if(!r.limits)return '';
 const years=seq(r.limits.start,r.limits.end);
 const ys=[...new Set([r.left,r.right,...years])].filter(valid).sort((a,b)=>a-b);
 return `<span class="range">${select('start',ys.map(y=>[y,y]),r.left,'开始年份')}<span>至</span>${select('end',ys.slice().reverse().map(y=>[y,y]),r.right,'结束年份')}</span>`;
}
function controls(r){
 const res=[];
 if(r.kind==='table')return fileControls(r);
 if(r.kind==='xiamen'){
  res.push(select('cityKey',Object.entries(DB.local.city).map(([k,v])=>[k,v.name]),r.cityKey,'厦门指标','variable'));
  if(r.cityGroups.length>1)res.push(select('cityView',r.cityGroups,r.cityView,'显示项目'));
  const pairs=DB.terms.combo.filter(([x,y])=>x===r.cityKey||y===r.cityKey).map(([x,y])=>x===r.cityKey?y:x);
  if(pairs.length&&(r.compare||r.labels.length===1&&r.labels[0]===DB.local.city[r.cityKey].columns[0]))res.push(select('compare',[['','加指标'],...pairs.map(k=>[k,DB.local.city[k].name])],r.compare||'','配对比较','variable'));
 }
 if(r.kind==='student'){
  res.push(select('course',Object.entries(DB.local.student).map(([k,v])=>[k,v.name]),r.course,'课程'));
  res.push(select('feature',Object.entries(DB.local.student[r.course].features).map(([k,v])=>[k,v.label]),r.feature,'分组依据'));
 }
 if(r.kind==='weather'){
  res.push(select('mode',r.modes,r.mode,'统计指标'));
  if(r.cuts.length)res.push(select('cut',r.cuts.map(n=>[n,'≥ '+n+(r.mode==='wet'?' mm':'°C')]),r.cut,'阈值'));
 }
 if(r.groups)res.push(select('group',r.groups,r.group,'分类'));
 if(r.kind==='world'){
  const vars=DB.measures.map(m=>[m.id,m.label]);
  if(r.hasPair||r.wide)res.push(select('view',r.hasPair?[['scatter','各地对比'],['dual','同一地区'],...(measures.get(r.keyX).unit===measures.get(r.keyY).unit?[['gap','差距排行']]:[])]:[['time','历年趋势'],['rank','各地排行']],r.view,'比较方式'));
  res.push(select('metricX',vars,r.keyX,'第一项指标','variable'));
  if(r.hasPair)res.push(select('metricY',vars.filter(([v])=>v!==r.keyX),r.keyY,'第二项指标','variable'));
  else if(!r.wide&&r.where.length===1)res.push(btn('addMetric',icon('add',15)+'加指标','','small'));
  if(!r.wide){
   const locs=Object.entries(countryNames).sort((a,b)=>a[1].localeCompare(b[1],'zh-CN'));
   r.where.slice(0,r.view==='dual'?1:5).forEach((sid,i)=>{
    res.push(select('place'+i,[...(i>0?[['','移除地区']]:[]),...locs.filter(([k])=>k===sid||!r.where.includes(k))],sid,'地区 '+(i+1),'place'));
   });
   if(!r.hasPair&&r.where.length<5)res.push(btn('addPlace',icon('add',15)+'加地区','','small'));
  }
 }
 res.push(annualControls(r));
 return `<div class="controls">${res.join('')}</div>`;
}
function legend(r){
 if(r.shape==='scatter')return esc(r.labels[1]+'（'+r.yUnit+'）');
 if(r.shape==='bars')return r.unit?esc('单位 · '+r.unit):'';
 if(r.labels.length===1)return esc(r.unit);
 return r.labels.map((n,i)=>`<span><i style="--c:${tint(i)}"></i>${esc(n)}</span>`).join('')+(r.unit?esc('（'+r.unit+'）'):'');
}
function reportBlock(r){
 const content=r.empty?'':`<figure class="plot-wrap">
 <div class="legend">${legend(r)}</div><div id="plot" tabindex="0" aria-label="图表，可使用方向键逐项查看"></div></figure>`;
 const links=[...(r.url?[out(r.url,r.owner,'small')]:[]),...r.refs.filter(pair=>pair[1]!==r.url).map(([label,url])=>out(url,label,'small'))];
 return `<section class="computed">
 <h2>${esc(r.name)}</h2>
 <p class="lead">${esc(r.head)}</p>
 ${r.message?'<p class="summary">'+esc(r.message)+'</p>':''}
 ${controls(r)}${content}
 <div class="annotations">${r.note.map(x=>`<p class="warn">${esc(x)}</p>`).join('')}${r.foot?`<p>${esc(r.foot)}</p>`:''}</div>
 <div class="below"><div class="source-links">${links.join('')||esc(r.owner)}</div><div class="actions">
 ${r.sourceIds?.length&&sourceMap.has(r.sourceIds[0])?toolButton(sourceMap.get(r.sourceIds[0])):''}
 ${r.dailyUrl?out(r.dailyUrl,'下载日值','secondary'):''}
 ${!r.empty?btn('data',icon('grid',16)+'数据表','','ghost')+btn('download',icon('download',16)+'导出','','secondary'):''}
 ${Object.keys(S.opts).length?btn('refresh','还原','','small'):''}</div></div></section>`;
}

function guided(a){
 const g=guide(a);
 S.guide=g;
 const tables=g.localTables.length?`<section class="route-wrap extra"><h3>厦门经济特区年鉴 · 2026</h3><div class="yearbook">${g.localTables.map(t=>out(t.url,t.tid+'　'+t.title,'text-source')).join('')}</div></section>`:'';
 const rows=g.routes.length>0;
 const displayed=new Set(planFields(g).flatMap(shownSources));
 const candidates=g.refs.filter(s=>!displayed.has(s)&&!g.disqualify.includes(s.id));
 const hideExtra=g.uni&&g.topics.some(t=>t.id==='rd-pisa-score');
 const sampleText=g.cols.length?btn('template',icon('download',16)+'空白表格','','secondary'):'';
 const only=`<label class="checkline"><input id="onlyPublic" type="checkbox" ${S.only?'checked':''}>仅公开来源</label>`;
 const intro=rows?`<div class="planGrid">${stepPanel([g.title,g.next].filter(Boolean))}
  ${fieldPanel(planFields(g),only)}</div>`:
  `<h2 class="lead">${esc(g.title)}</h2><p class="summary">${esc(g.next)}</p>`;
 const details=g.warning?'<p class="warn">'+esc(g.warning)+'</p>':'';
 const links=(!rows||g.noMatch||candidates.length>0&&!hideExtra)?`<section class="route-wrap extra">
 ${split('<h3>'+(g.noMatch?'查文献与数据':!rows?'数据来源':'其他来源')+'</h3>',btn('finder','数据库导航'+icon('right',15),'','small'))}
 ${sourceList((g.noMatch||!rows?g.refs:candidates).slice(0,4))}</section>`:'';
 return `<section class="guided">${intro}${tables}${details}
 <div class="actions guide-actions">${sampleText}${g.questions.length?btn('questions','调查问题','','ghost'):''}
 ${btn('uploadNow',icon('attach',16)+'用自己的数据','','ghost')}
 ${btn('plan','导出提纲','','ghost')}</div>${links}</section>`;
}
function headerLine(){
 let title=S.q.replace(/\s*\n\s*/g,' ').trim();
 const question=S.study?.plan.question;
 if(question&&question.length<=64&&(title.length>30||S.q.includes('\n'))&&question.length<title.length)title=question;
 else if(S.q.length>240||S.q.includes('\n'))title='所选材料';
 else if(title.length>94)title=title.slice(0,91)+'…';
 return `<div class="question"><h1>${esc(title||'分析表格')}</h1>${btn('edit',icon('pen',17),'','square','修改问题')}</div>`;
}
function directlyNamed(q,a){
 if(S.file||q.length>90||paperOnly(q)&&!a.named.length)return [];
 const term=q.trim().replace(/^[\s想我]*(?:找一下|查一下|搜索|查找|打开|进入|查询|找|查)?\s*/,'').replace(/(?:的)?(?:批量下载|导数据|数据接口|批量取数|批量|怎么下载|如何下载|怎么用|怎么进|从哪进|接口|数据下载|数据库入口|怎么访问|官网|入口|数据库|MCP|API|SDK|CLI|Skill|取数工具|工具|取数|能用吗|下载|访问权限|权限|支持什么|是否能用|能不能用|学校有吗|怎么取数|[？?！!])+\s*$/gi,'').trim();
 const list=sourceSearch(term,'',true);
 if(!term||!list.length)return [];
 const s=list[0];
 return [s.name,s.id,...s.tags].some(n=>star(n)===star(term))||a.named.some(t=>t.id===s.id)&&star(term).length<=20?list:[];
}
async function ask(value,fromExt=false,offline=false){
 let q=value.trim().slice(0,12000);
 if(!modelSession.secretFree(q)){notice('请从问题中删除密钥。');return}
 const intent=!S.file&&toolRequest(q);
 if(intent){
  S.version++;S.qdb='';S.tool=intent==='batch'?'any':intent;S.subject='';S.filter='';S.limit=18;
  finder(false,true);if(intent==='batch')dataMenu();return;
 }
 if(!q&&!S.file){notice('写下一个想研究的问题，或添加表格。');$('q')?.focus();return}
 if(!S.file&&q.includes('\n')&&/[\t,，]/.test(q.split('\n')[0])&&q.split('\n').slice(1,3).every(x=>/[\t,，]/.test(x))){
  try{const f=splitRows(q);if(f.cols.length>=2&&f.rows.length&&f.cols.every(c=>c.length<55)&&(q.includes('\t')||f.rows.some(row=>row.some(x=>valid(numeric(x)))))){S.file=profileTable(f);q=''}}catch(e){if(q.includes('\t')||q.includes(',')){notice(e.message);return}}
 }
 if(!S.file&&!offline&&!fromExt&&modelSession.active()&&!directlyNamed(q,infer(q)).length){
  requestDesign(q);return;
 }
 cancelModel();S.pending=null;S.study=null;S.thread=null;
 S.q=q;S.input=q;S.opts={};S.selection={};S.exclude.clear();S.guide=null;S.report=null;
 const my=++S.version;
 const a=infer(q);S.only=a.publicOnly;
 if(S.file)a.kind='table';
 const named=directlyNamed(q,a);a.direct=named;
 S.active=a;
 if(named.length){a.kind='';S.report=null;renderAnswer(true);return}
 try{
  const data=await dataFor(a.kind);
  if(my!==S.version)return;
  S.report=compute(a,S.opts,data);
 }catch(err){
  S.report=null;a.error=true;
  console.warn('未能读取统计数据。');
 }
 renderAnswer(true);
}
function renderAnswer(top=false){
 const a=S.active;if(!a){home();return}
 const r=S.report;
 let content='';
 if(a.direct?.length){
  content=`<section class="direct-results">${sourceList(a.direct.slice(0,8))}${btn('moreDB','在数据库导航中查看'+icon('right',16),'','link')}</section>`;
 }else if(r){
  const refs=r.sourceIds.map(id=>sourceMap.get(id)).filter(Boolean);
  const secondary=refs.length&&r.kind!=='table'?`<details class="more-sources"><summary>${r.empty?'其他可查来源':'相关数据库'}${icon('down',17)}</summary>${sourceList(refs)}</details>`:'';
  content=reportBlock(r)+secondary;
 }else if(!S.study)content=(a.error?'<p class="warn">浏览器未能载入统计数据，可以直接查看来源。</p>':'')+guided(a);
 if(!S.file&&!S.thread)S.thread=newThread();
 if(S.study)content=studyScreen(r,content);
 const reset=S.file?btn('clearFile',icon('close',16)+'移除表格','','small'):threadControls();
 setPage('result',`<article class="answer${!r?' plan':''}${(S.study&&S.study.tab==='plan'||!r&&!a.direct?.length&&S.guide?.routes.length)?' researchView':''}">
 ${split(btn('home',icon('back',15)+'新问题','','small'),reset)}
 ${headerLine()}${content}
 ${S.file?`<form id="follow"><label>${icon('pen',17)}<input autocomplete="off" maxlength="300" id="followQ" aria-label="继续提问" placeholder="继续分析这份表格…"></label><button type="submit" class="square" title="继续" aria-label="继续">${icon('arrow',20)}</button></form>`:followComposer()}</article>`,top);
 bindFollow();
 if($('onlyPublic'))$('onlyPublic').onchange=e=>{S.only=e.target.checked;renderAnswer()};
 $('follow').onsubmit=e=>{e.preventDefault();follow($('followQ').value.trim())};
 for(const el of document.querySelectorAll('.controls select'))el.onchange=()=>adjust(el.id,el.value);
 paint();
}
async function refreshReport(){
 const my=++S.version;
 try{
  const a=S.active,d=await dataFor(a.kind);
  if(my!==S.version||S.view!=='result')return;
  S.report=compute(a,S.opts,d);renderAnswer();
 }catch{toast('无法计算这一组合，请更换范围。')}
}
function adjust(id,value){
 const a=S.active,r=S.report,o=S.opts;
 if(['year','start','end','cut','cx','cy'].includes(id)){
  o[id]=Number(value);if(id==='cx'&&r.style==='corr')delete o.cy;
 }else if(id==='calc'){S.opts={calc:value}}
 else if(id==='compare'){o.compare=value;delete o.cityView}
 else if(id==='cityKey'){S.opts={cityKey:value,compare:''}}
 else if(id==='mode'){o.mode=value;delete o.cut}
 else if(id==='view'){o.view=value;delete o.year;delete o.start;delete o.end}
 else if(id.startsWith('place')){
  const loc=[...r.where];loc[+id.slice(5)]=value;o.loc=loc.filter(Boolean);if(!o.loc.length)o.loc=['CHN'];
 }else if(['metricX','metricY'].includes(id)){
  const ps=[r.keyX,r.keyY];ps[id==='metricX'?0:1]=value;
  o.metrics=[...new Set(ps.filter(Boolean))];if(o.metrics.length===1)o.view='time';
  delete o.year;
 }else o[id]=value;
 refreshReport();
}
function follow(text){
 if(!text||S.researchJob)return;
 if(!S.file&&S.thread&&(S.study||S.thread.turns.length||S.thread.mode!=='auto'||modelSession.active())){
  if(!modelSession.secretFree(text)){notice('请先从问题中删除密钥。');return}
  if(!modelSession.active()){modelSession.toggle(document.querySelector('#follow [data-act=model]'));return}
  requestDesign(text,true);return;
 }
 if(S.thread)S.thread.draft='';
 const r=S.report;
 if(/^(只用|仅用|只要|只看|只找|仅看|仅限)(公开|免费)/.test(text)&&!r){S.only=true;renderAnswer();return}
 if(/^(去掉|不用|没有|排除|不要)/.test(text)&&S.guide){
  const raw=text.replace(/^(去掉|不用|没有|排除|不要)/,'').trim();
  const hits=sourceSearch(raw,'',true);
  if(hits.length){hits.slice(0,2).forEach(s=>S.exclude.add(s.id));renderAnswer();return}
 }
 if(r&&r.kind!=='table'){
  const a=infer(text),loc=a.loc,ps=a.range;
  if(r.kind==='world'&&loc.length&&(!a.metrics.length||/换|改|就看|加上|对比|再看/.test(text))){
   S.opts.loc=/加上|再加|也加/.test(text)?[...new Set([...r.where,...loc])].slice(0,5):loc;
   S.opts.view=r.hasPair?'dual':'time';
   if(a.metrics.length)S.opts.metrics=a.metrics;
   if(ps[0])S.opts.start=ps[0];if(ps[1])S.opts.end=ps[1];
   refreshReport();return;
  }
  if(r.kind==='weather'&&/(\d+)(度|℃|°C|毫米|mm)/i.test(text)){
   const n=+text.match(/(\d+)(?:度|℃|°C|毫米|mm)/i)[1];if(r.cuts.includes(n)){adjust('cut',String(n));return}
  }
  if(r.limits&&!r.hideTime&&ps.some(valid)&&!a.metrics.length&&!loc.length&&!a.kind&&text.length<=24){
   if(r.wide)S.opts.year=ps[1]??ps[0];else{S.opts.start=ps[0]??r.limits.start;S.opts.end=ps[1]??r.limits.end}
   refreshReport();return;
  }
 }
 if(/^(限制在|只想|再加|只考虑|研究对象|样本是|限定|补充|考虑|数据来自|只研究|只用|用的是)/.test(text)&&!S.file)ask(S.q+'，'+text);else ask(text);
}
function replaceModal(html,title){showDialog(title,html)}
function dialogData(){
 const r=S.report;
 const title='数据表 · '+r.rows.length.toLocaleString()+' 行';
 const body=`<div class="table-wrap"><table><thead><tr>${r.keys.map(x=>'<th>'+esc(x)+'</th>').join('')}</tr></thead><tbody>
 ${r.rows.slice(0,300).map(row=>'<tr>'+row.map(v=>'<td>'+esc(v==null?'—':valid(v)?fmt(v,6):v)+'</td>').join('')+'</tr>').join('')}
 </tbody></table></div>${r.rows.length>300?'<p class="muted">预览前 300 行，下载包含所有行。</p>':''}<div class="dialog-tail">${btn('csv',icon('download',16)+'下载 CSV','','primary')}</div>`;
 showDialog(title,body);
}
function cleanName(x){return String(x??'').replace(/[\\/:*?"<>|\r\n\0]/g,' ').trim().slice(0,65)}
function markdown(){
 const r=S.report;
 if(r)return ['# '+r.name,'',r.head,r.message,'',...r.note,r.foot,'',r.url?'[来源 · '+r.owner+']('+r.url+')':r.owner,...r.refs.filter(([,url])=>url!==r.url).map(([s,u])=>'['+s+']('+u+')'),'','鹭问 · '+DB.date].join('\n');
 const g=S.guide;
 return ['# 研究提纲','',g.title,g.next,g.warning||'','',...planFields(g).map(r=>{
  const links=shownSources(r).map(s=>{
   const a=seriesInfo(r,s);
   return (r.picked&&s===r.selected?'已选':'候选')+' ['+a.name+']('+a.url+')';
  });
  return '- '+[roleTitle(r.role),r.name,r.measure,links.join('　')||'自行采集'].filter(Boolean).join('　');
 }),'',...g.questions,'',...g.localTables.map(t=>'['+t.title+']('+t.url+')'),...g.refs.slice(0,5).map(s=>'['+s.name+']('+s.url+')'),'','鹭问 · '+DB.date].join('\n');
}
async function copyText(s,b){
 try{await navigator.clipboard.writeText(s);if(b){const old=b.innerHTML;b.textContent='已复制';setTimeout(()=>b.innerHTML=old,1600)}else toast('已复制')}
 catch{showDialog('复制内容','<textarea class="pastetext" readonly id="copyFallback">'+esc(s)+'</textarea>',true);$('copyFallback').select()}
}

function openPaste(){
 showDialog('粘贴材料',`<textarea id="pasteText" class="pastetext" aria-label="论文片段、表头或表格" maxlength="12000" placeholder="粘贴论文中的数据说明、变量表，或从表格复制几行。"></textarea><p class="error" role="alert" id="pasteErr"></p><div class="dialog-tail">${btn('usePaste','使用这段材料','','primary')}</div>`);
 $('pasteText').focus();
}
function act(name,v,b){
 const r=S.report,d=$('modal');
 switch(name){
  case 'model':modelSession.toggle(b);break;
  case 'tuneModel':modelSession.toggle(b,true);break;
  case 'extensionHelp':extensionGuide();break;
  case 'getAgent':agentInstall();break;
  case 'copyInstall':copyText(installPrompt,b);break;
  case 'viewLocalOnly':ask(S.q,false,true);break;
  case 'stopModel':finishPending();break;
  case 'offlineOnce':if(S.pending)ask(S.pending.text,false,true);break;
  case 'retryModel':if(S.pending){if(modelSession.active())requestDesign(S.pending.text,S.pending.follow);else modelSession.settings()}break;
  case 'studyTab':S.study.tab=v;renderAnswer(true);break;
  case 'studyDownload':downloadFile('鹭问-研究方案.md',studyMarkdown(),'text/markdown;charset=utf-8');break;
  case 'checkSample':checkSample();break;
  case 'studyTemplate':csvDownload('鹭问-采集表',['匿名编号','观测时间',...new Set(S.study.plan.variables.map(v=>v.name))],[]);break;
  case 'groupFields':switchFieldView(b);break;
  case 'chooseStudySource':chooseFieldSource(v);break;
  case 'changeStudySource':updateField(v,false);break;
  case 'studyUndo':changeVersion(S.thread.index-1);break;
  case 'studyNext':changeVersion(S.thread.index+1);break;
  case 'showVersion':changeVersion(+v);break;
  case 'jumpDiscussion':focusDiscussion();break;
  case 'studyHandoff':handoff();break;
  case 'studyJSON':downloadFile('鹭问-研究方案.json',JSON.stringify(studyPacket(),null,2),'application/json;charset=utf-8');d.close();break;
  case 'home':home();break;
  case 'edit':home(true);break;
  case 'resume':renderAnswer(true);break;
  case 'finder':case 'saved':
   cancelModel();S.pending=null;S.version++;finder(name==='saved');break;
  case 'moreDB':S.qdb=S.active.direct[0].name;S.tool='';S.filter='';S.subject='';finder(false,true);break;
  case 'shuffle':S.batch=(S.batch+1)%ideas.length;samples();break;
  case 'sample':$('q').value=S.input=ideas[S.batch][+v];if(modelSession.active()){$('q').focus();fitInput()}else ask(S.input);break;
  case 'attach':$('attachMenu').hidden=!$('attachMenu').hidden;break;
  case 'choose':$('file').click();break;
  case 'detach':S.file=null;S.report=null;S.active=null;fileJob++;attachment();$('suggest').hidden=false;$('q').placeholder='写下你的想法，或粘贴一段论文…';modelSession.update();break;
  case 'clearFile':S.file=null;S.report=null;S.active=null;home(true);break;
  case 'uploadNow':home(true);$('file')?.click();break;
  case 'paste':openPaste();break;
  case 'usePaste':{
   const t=$('pasteText').value.trim();if(!t){$('pasteErr').textContent='请先粘贴一段内容。';return}
   if(t.includes('\t')&&t.includes('\n')){
    try{const rows=splitRows(t);d.close();useTable(rows)}catch(e){$('pasteErr').textContent=e.message}
   }else{d.close();$('q').value=[S.input,t].filter(Boolean).join('\n').slice(0,12000);S.input=$('q').value;fitInput();$('q').focus()}
   break;
  }
  case 'resetDB':finder(S.view==='saved');break;
  case 'loadMore':S.limit+=30;listDB();break;
  case 'source':infoSource(v);break;
  case 'star':{
   if(!sourceMap.has(v))return;
   if(S.saved.has(v))S.saved.delete(v);else S.saved.add(v);
   try{localStorage.setItem(saveKey,JSON.stringify([...S.saved]))}catch{toast('收藏仅保留在当前页面')}
   for(const el of document.querySelectorAll('[data-act="star"][data-val="'+v+'"]'))el.outerHTML=starButton(v);
   nav();if(S.view==='saved')listDB();break;
  }
  case 'tools':toolDialog(v);break;
  case 'copyUrl':copyText(v,b);break;
  case 'dataMenu':dataMenu();break;
  case 'openSet':{
   if(!samplesById[v])break;
   d.close();S.file=null;S.guide=null;S.report=null;ask(samplesById[v][1],false,true);break;
  }
  case 'batch':batchDialog();break;
  case 'recipe':recipeDialog(v?recipeFor(v):recipe(r));break;
  case 'copyRecipe':copyText($('recipeText').textContent,b);break;
  case 'batchRecipe':batchFormRecipe();break;
  case 'markAll':{
   const boxes=[...$('detailBody').querySelectorAll('[name="'+v+'"]')].filter(x=>!x.parentElement.hidden);
   const check=boxes.some(x=>!x.checked);boxes.forEach(el=>el.checked=check);batchStatus();break;
  }
  case 'batchCSV':batchCSV();break;
  case 'alt':chooseFieldSource(v,true);break;
  case 'useAlt':updateField(v,true);break;
  case 'dismiss':d.close();break;
  case 'backSheet':returnSheet();break;
  case 'refresh':S.opts={};refreshReport();break;
  case 'addPlace':{
   const list=Object.entries(countryNames).filter(([k])=>!r.where.includes(k)).sort((a,b)=>a[1].localeCompare(b[1],'zh-CN'));
   showDialog('添加地区',`<input type="search" id="pickTerm" autocomplete="off" aria-label="查国家或地区" placeholder="国家、地区或三位代码"><div class="place-list" id="placeList">${list.map(([k,l])=>btn('pickPlace',esc(l)+'<small>'+esc(k)+'</small>',k,'pick')).join('')}</div>`);
   $('pickTerm').oninput=e=>{const q=norm(e.target.value);for(const el of $('placeList').children)el.hidden=!norm(el.textContent+' '+DB.english[el.dataset.val]).includes(q)};
   $('pickTerm').focus();break;
  }
  case 'pickPlace':d.close();S.opts.loc=[...r.where,v];refreshReport();break;
  case 'addMetric':
   showDialog('添加指标',`<div class="choice-list">${DB.measures.filter(m=>m.id!==r.keyX).map(m=>btn('pickMetric','<span>'+esc(m.label)+'<small>'+esc(m.note)+'</small></span>'+icon('add'),m.id,'alt-row')).join('')}</div>`);break;
  case 'pickMetric':d.close();S.opts.metrics=[r.keyX,v];S.opts.view='dual';refreshReport();break;
  case 'data':dialogData();break;
  case 'download':
   showDialog('导出',`<div class="choice-list">${btn('csv',icon('grid')+'数据表 CSV','','alt-row')}${recipe(r)?btn('json',icon('grid')+'数据与出处 JSON','','alt-row'):''}${btn('svg',icon('trend')+'图表 SVG','','alt-row')}${btn('plan',icon('paper')+'结果与出处 Markdown','','alt-row')}${recipe(r)?btn('recipe',icon('copy')+'复制批量调用参数','','alt-row'):''}${r.kind==='world'?btn('batch',icon('download')+'批量下载其他指标','','alt-row'):''}</div>`);break;
  case 'json':{
   const selected=recipe(r);
   if(selected)downloadFile('鹭问-'+cleanName(r.name)+'.json',JSON.stringify({request:selected,source:r.url,links:r.refs,columns:r.keys,notes:[r.foot,...r.note],rows:r.rows},null,2),'application/json;charset=utf-8');
   d.close();break;
  }
  case 'csv':csvDownload('鹭问-'+cleanName(r.name),r.keys,r.rows);d.close();break;
  case 'svg':downloadFile('鹭问-'+cleanName(r.name)+'.svg',plotExport(r),'image/svg+xml;charset=utf-8');d.close();break;
  case 'plan':downloadFile('鹭问-'+(r?'结果':'研究提纲')+'.md',markdown(),'text/markdown;charset=utf-8');d.close();break;
  case 'template':csvDownload('鹭问-记录表',S.guide.cols,[]);break;
  case 'questions':showDialog('匿名调查 · 参考问题',`<ol class="qs">${S.guide.questions.map(x=>'<li>'+esc(x)+'</li>').join('')}</ol><p class="muted">参与者自愿回答，不收集姓名、学号和联系方式。</p>${btn('copyQuestions','复制问题','','secondary')}`);break;
  case 'copyQuestions':copyText(S.guide.questions.join('\n'),b);break;
  case 'privacy':showDialog('隐私',`<section class="info-block"><p>默认在当前页面检索与计算。接入模型后，提问、当前方案、近期对话和公开资料摘要会发往所选服务。使用手机配对时，仅加密的连接信息经过鹭问网站，两分钟后失效。问题和回复通过两台设备之间的加密连接传输，模型密钥留在电脑一侧。${campusHost?'使用南强智枢时，'+(campusHost.personal?'本机':'此站点')+'会转发 API 密钥和请求，转发程序不保存密钥、提问和回复。':''}导入表格只在本页分析，不随请求上传。请勿在提问中填写敏感信息。</p><p>默认密钥只用于本页，可反复提问。选择「记住此设备」后，本浏览器加密保存这把密钥和对应的模型、思考档位。能使用这个浏览器配置的人也能调用账户。在模型列表的「管理」中可逐个移除模型或断开整条连接。问题、对话、各版方案和导入的表格仅在本页保留，收藏只保存来源编号。模型服务的数据保留方式由其条款决定。</p><p>打开外部数据库会前往对应网站。表格、提纲和图表导出到你的设备，分享前请检查其中的字段和内容。</p>${S.saved.size?btn('forget','清除所有收藏','','secondary'):''}</section>`);break;
  case 'forget':b.textContent='确认清除 '+S.saved.size+' 个收藏';b.dataset.act='forgetYes';break;
  case 'forgetYes':S.saved.clear();try{localStorage.removeItem(saveKey)}catch{}d.close();nav();if(S.view==='saved'||S.view==='finder')listDB();if(S.view==='result')renderAnswer();break;
  case 'about':showDialog('关于鹭问',`<section class="info-block"><p>为研究问题查找数据、计算和比较的独立工具。灵感来自厦门大学芙蓉湖。与学校和图书馆无隶属关系。</p>
  <p>默认在本页匹配资料和计算统计。接入个人模型后可定制研究方案，并结合候选资料和试算结果修订。模型提出的方案和候选来源仍需核实。</p>
  <h3>馆藏目录</h3><p>${out('https://library.xmu.edu.cn/sjklb_sjkdh.jsp?urltype=tree.TreeTempUrl&wbtreeid=5231','厦大图书馆数据库导航')} · ${DB.date}。馆藏状态、校外访问与批量授权以馆方、平台和账户权限为准。</p></section>`);break;
 }
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]');
 if($('attachMenu')&&b?.dataset.act!=='attach')$('attachMenu').hidden=true;
 if(b&&!b.disabled)act(b.dataset.act,b.dataset.val,b);
 if(e.target===$('modal'))$('modal').close();
});
$('modal').addEventListener('close',()=>{if(!$('modal').open){$('sheet').replaceChildren();S.sheet=[]}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('attachMenu'))$('attachMenu').hidden=true});
document.querySelector('footer').insertAdjacentHTML('afterbegin',`<div class="installLinks">${btn('getAgent',icon('cube',15)+'安装鹭问插件')}${out(repository,'GitHub 仓库')}</div><span></span>`);
document.addEventListener('click',e=>{
 const link=e.target.closest('[data-package]');
 if(!link)return;
 if(link.dataset.package==='extension'){
  // Keep the original anchor attached until the browser starts its download.
  setTimeout(extensionGuide,0);
 }else if($('afterDownload'))$('afterDownload').hidden=false;
});
home();
phoneLink.join();

// Use a separate dialog so an open model form keeps its unsaved values.
function extensionGuide(){
 if($('extensionGuide'))return;
 const guide=document.createElement('dialog');
 guide.id='extensionGuide';
 guide.setAttribute('aria-labelledby','guideTitle');
 const mobile=/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
 const edge=/Edg[A-Za-z]*\//.test(navigator.userAgent);
 const question=S.pending?.text||S.thread?.draft||$('q')?.value||'';
 guide.innerHTML=`<div class="dialog-head"><h2 id="guideTitle">安装鹭问扩展</h2>
  <button type="button" class="square" aria-label="关闭安装步骤">${icon('close')}</button></div>
  <div class="guideBody">
   ${mobile?'<p class="installedNote">扩展需要在电脑上安装。请在电脑上打开鹭问下载。</p>':''}
   <div class="browserChoice"><button type="button">Chrome</button><button type="button">Edge</button></div>
   <ol>
    <li><strong>解压 luwen-extension.zip</strong><p>右键选择「全部解压」，安装后保留文件夹。</p></li>
    <li><strong>把地址粘贴到浏览器地址栏，按回车</strong>
     <div class="guideAddress"><code></code><button type="button" class="link">复制地址</button></div>
    </li>
    <li><strong>在扩展管理页打开「开发者模式」</strong>
     <div class="guideMock" aria-label="扩展管理页操作示意"><small>示意</small><span><i></i>开发者模式</span><b></b></div>
     <p>点击加载按钮，选择包含 manifest.json 的文件夹。</p>
    </li>
    <li><strong>在新打开的鹭问扩展页继续</strong><p>连接校园网或学校 VPN，填入南强智枢 Key，点「启用模型」后粘贴问题。下次从工具栏的「扩展 → 鹭问」打开。</p>
    ${question?'<button type="button" class="secondary copyQuestion">复制原问题</button>':''}</li>
   </ol>
  </div>`;
 const buttons=guide.querySelectorAll('.browserChoice button');
 const address=guide.querySelector('code');
 function choose(isEdge){
  buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===Number(isEdge))));
  address.textContent=(isEdge?'edge':'chrome')+'://extensions/';
  guide.querySelector('.guideMock b').textContent=isEdge?'加载解压缩的扩展':'加载已解压的扩展程序';
 }
 buttons.forEach((b,i)=>b.onclick=()=>choose(i===1));
 choose(edge);
 async function copy(text,b){
  try{
   await navigator.clipboard.writeText(text);
   const original=b.dataset.label||b.textContent;
   b.dataset.label=original;b.textContent='已复制';
   setTimeout(()=>b.textContent=original,1500);
  }catch{
   let field=guide.querySelector('textarea');
   if(!field){
    field=document.createElement('textarea');field.readOnly=true;
    field.setAttribute('aria-label','手动复制');field.className='pastetext';
   }
   b.parentElement.after(field);field.value=text;field.focus();field.select();
  }
 }
 address.nextElementSibling.onclick=e=>copy(address.textContent,e.currentTarget);
 if(question)guide.querySelector('.copyQuestion').onclick=e=>copy(question,e.currentTarget);
 guide.querySelector('.square').onclick=()=>guide.close();
 guide.addEventListener('close',()=>guide.remove(),{once:true});
 document.body.append(guide);guide.showModal();
}
