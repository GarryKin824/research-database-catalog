// Evidence belongs to one field and one dataset. A keyword hit cannot certify a column.
const fieldLedger=DB.fieldEvidence;
const fieldMatch=(pattern,text)=>new RegExp(pattern,'i').test(text);
function evidenceContext(q,plan){
 const subject=q+' '+plan.question+' '+plan.unit;
 const scope=subject+' '+plan.variables.map(v=>v.measure).join(' ');
 const find=t=>places(t.replace(/全国|国内生产总值|world bank|worldcover|dynamic world/gi,' '));
 const loc=find(q).length?find(q):find(subject);
 const countries=loc.filter(c=>c!=='WLD'||loc.length===1);
 const foreign=countries.length&&!countries.includes('CHN')||/海外|跨国|全球|日韩|欧盟/.test(subject)&&!/(?:中国|我国|中美)/.test(subject);
 const region=localPattern.test(subject)||fieldMatch(DB.research.regional,subject);
 const time=period(q).some(Boolean)?period(q):period(plan.question+' '+plan.unit);
 const pisa=fieldMatch(fieldLedger.groups.pisa.scope,scope);
 const result={subject,scope,countries,foreign,region,time,pisa};
 result.wdi=!pisa&&!region&&plan.variables.some(v=>metricCode(v,result));
 return result;
}
function fieldAllowed(s,c){
 if(c.foreign&&fieldLedger.chinaOnly.includes(s.id))return false;
 if(s.id==='student-study'&&(c.pisa||c.countries.some(k=>k!=='PRT')))return false;
 if(s.id==='rd-pisa'&&(/高校|大学生|本科生|研究生|幼儿园/.test(c.subject)||c.time.some(y=>y&&y!==2022)))return false;
 if(s.id==='ext-world-bank-wdi'&&(c.region||c.pisa))return false;
 return true;
}
function limitedTable(kind,text){
 const p=fieldLedger.summaries[kind];
 if(!p||!fieldMatch(p,text))return '';
 return {student:'课程分组均值不能替代所需的学生记录。',museum:'入藏汇总表没有作者明细，请按作品和作者表计算。',planet:'发现数量汇总表没有行星参数，请取逐颗行星的记录。'}[kind];
}
function metricCode(v,c){
 if(c.pisa||c.region||!(c.countries.length||/经济体|国家层面|世界银行|WDI|跨国/i.test(c.scope)))return null;
 const compact=t=>norm(t).replace(/\s/g,'');
 const text=compact(v.name).replace(new RegExp('(?:'+fieldLedger.limits.annualChange+')$'),'');
 const details=v.measure.toUpperCase();
 const codes=[...measures.keys()].filter(k=>details.includes(k));
 const named=[...measures.values()].filter(m=>[m.label,m.id,m.original,...m.words].some(a=>compact(a)===text));
 if(codes.length>1||named.length>1)return null;
 if(codes.length===1&&named.length&&named[0].id!==codes[0])return null;
 const m=measures.get(codes[0])||named[0];
 if(!m||!named.length&&!text.includes(compact(m.label)))return null;
 if(m.id==='NY.GDP.PCAP.KD'&&/现价|当年价|current|PPP|购买力平价/i.test(v.name+v.measure))return null;
 return m;
}
function coverage(check,world,c,derived){
 const src=world?.series[check.code];
 if(!src||!c.countries.length||!c.time.some(Boolean))return;
 const lo=c.time[0]||world.start,hi=c.time[1]||world.end;
 if(hi<lo)return;
 let n=0;
 const validYears=[];
 for(let year=lo;year<=hi;year++){
  const count=c.countries.filter(code=>{
   const has=y=>Number.isFinite(src.data[code]?.[y-world.start]);
   return has(year)&&(!derived||year>lo&&has(year-1));
  }).length;
  if(count===c.countries.length)validYears.push(year);
  n+=count;
 }
 const total=(hi-lo+(derived?0:1))*c.countries.length;
 check.status=!n?'gap':n<total?'partial':derived?'derived':'observed';
 check.sample=spanText(lo,hi)+' · '+c.countries.map(k=>countryNames[k]||k).join('、')+' '+(total?n+'/'+total:'0')+(derived?' 对相邻年':' 个有效值');
 check.years=validYears;
}
function marketCoverage(p,id,c){
 const snapshot=fieldLedger.samples;
 const series=snapshot.markets?.[p.code==='MP1'?'usmpd_MP1':id];
 if(!series)return;
 const [start,end]=c.time;
 const lo=start||+series.first.slice(0,4),hi=end||+series.last.slice(0,4);
 const entries=Object.entries(series.years).filter(([year])=>+year>=lo&&+year<=hi);
 const n=k=>entries.reduce((sum,[,counts])=>sum+counts[k],0);
 const total=n(0),valid=n(1);
 const clipped=lo<+series.first.slice(0,4)||hi>+series.last.slice(0,4)||id==='sp500'&&lo===+series.first.slice(0,4);
 const status=!valid?'gap':clipped||total>valid?'partial':p.status==='derived'?'derived':'observed';
 p.status=status;
 p.sample=(!valid?'无当期记录':clipped?'时段不全 · ':'')+(valid?valid+'/'+total+' 条原表记录非空':'');
 p.note+='已核原表 '+series.first+' 至 '+series.last+'。'+(id==='sic12'?'统计市值加权日表 12 列均非缺失的日期。':'')+
  '日期覆盖指原表首尾记录，未对齐其他来源。';
 if(p.source==='ext-fred')p.url=p.proof;
}
function planetCoverage(p,c,whole){
 const comp=/pscomppars/i.test(whole)||!/(\bPS\b|默认解|default_flag)/i.test(whole)&&/pscomppars/i.test(c.subject);
 if(comp){p.table='NASA PSCompPars';p.join='pl_name，每颗行星一行'}
 const samples=fieldLedger.samples;
 const rows=comp?samples.pscomppars:samples.ps;
 const time=c.time,words=c.subject;
 if(!time.every(Boolean)||time[0]>time[1])return;
 const cols=p.code.split(' + ').filter(name=>samples.columns.includes(name));
 if(!cols.length)return;
 const methods=[];
 if(/凌星|凌日|\bTransit\b/i.test(words))methods.push(['T','凌星']);
 if(/径向速度|视向速度|Radial Velocity/i.test(words))methods.push(['R','径向速度']);
 if(!methods.length)methods.push(['','全部方法']);
 let incomplete=false,empty=true;
 const groups=methods.map(([id,label])=>{
  const items=rows.filter(([year,m])=>(!id||id===m)&&time[0]<=year&&year<=time[1]);
  const sum=k=>items.reduce((n,row)=>n+row[2+samples.columns.indexOf(k)],0);
  const total=sum('rows');
  const parts=cols.map(k=>{
   const n=sum(k);
   if(n<total||!total)incomplete=true;
   if(n)empty=false;
   const tag=cols.length>1?({pl_rade:'半径',pl_bmasse:'质量',pl_bmassprov:'质量类型'}[k]||k)+' ':'';
   return tag+n+'/'+total+(k==='pl_orbper'&&sum('limits')?'（另有 '+sum('limits')+' 个限值）':'');
  });
  return label+' '+parts.join('、');
 });
 p.status=empty?'gap':incomplete?'partial':'observed';
 const period=spanText(...time);
 p.sample=cols.length===1?groups.join(' · '):proofLabels[p.status]+' · 逐列查看';
 p.note+=(cols.length>1?groups.join(' · ')+'。':'')+period+' 年发现记录，'+(cols[0]==='pl_orbper'?'仅计正的周期点值':'按列统计非空记录')+'。未合并其他筛选条件。快照 '+samples.date+'。';
 if(time[1]>+samples.date.slice(0,4)&&!empty)p.status='partial';
}
function artCoverage(p,c){
 if(!c.time.every(Boolean)||c.time[0]>c.time[1]||/创作年|创作于/.test(c.subject)&&!/入藏/.test(c.subject))return;
 const samples=fieldLedger.samples;
 const rows=samples.works.filter(([y])=>y&&y>=c.time[0]&&y<=c.time[1]);
 const col=samples.worksColumns.slice(1).find(k=>p.code.includes(k)&&k!=='ConstituentID')||
  (p.code.includes('ConstituentID')?'ConstituentID':'rows');
 if(p.code==='Date')return;
 const sum=k=>rows.reduce((n,row)=>n+row[1+samples.worksColumns.indexOf(k)],0);
 const total=sum('rows'),n=sum(col);
 const text={rows:'有入藏日期',ConstituentID:'有作者 ID',Gender:'作者性别全有记录',Classification:'有作品类别',Department:'有部门'};
 p.sample=text[col]+' '+n+'/'+total;
 if(!n)p.status='gap';
 else if(n<total||c.time[1]>+samples.date.slice(0,4))p.status='partial';
 else if(p.status!=='derived')p.status='observed';
 p.note+=spanText(...c.time)+' 年入藏，按作品计。'+(col==='Gender'?'全部作者标签为 female 或 male 的作品有 '+sum('binary')+' 件，其他非空标签单列。':'')+
 '不含入藏日期未知的作品。快照 '+samples.date+'。';
}
function selectedField(g,id,v){
 const title=g.fields.find(f=>fieldMatch(f.match,v.name));
 const explicit=f=>f.code.split(/ [·+] |–/).some(code=>/^[\w]+$/.test(code)&&
  new RegExp('(?:^|[^a-z0-9_])'+code+'(?![a-z0-9_])','i').test(v.measure));
 const field=title||g.fields.find(f=>fieldMatch(f.match,v.measure)&&explicit(f));
 if(!field)return null;
 if(!['pisa','planet'].includes(id))return {field,title};
 const columns=[field,...g.fields.filter(f=>f!==field&&explicit(f)&&
  (id==='planet'?/^(?:pl_|sy_|st_|disc_)/.test(f.code)&&!/^(?:pl_name|disc_year)$/.test(f.code):
   /^(?:CNTSCHID|CNTSTUID)$/.test(f.code)&&/标识|匹配|编号|ID/i.test(v.name)))];
 return {title,field:{...field,code:columns.map(f=>f.code).join(' + '),note:columns.map(f=>f.note).join('')}};
}
function sourceProof(v,c,world,topics){
 for(const rule of DB.routing.derived){
  if(fieldMatch(rule.title,v.name)&&(!rule.scope||fieldMatch(rule.scope,c.subject)))
   return {status:'derived',code:rule.code,note:rule.note};
 }
 if(v.mode==='manual')return null;
 const whole=v.name+' '+v.measure;
 if(c.pisa&&fieldMatch(fieldLedger.limits.pisa,v.name))
  return {status:'gap',note:'学生表中未核到这个口径，不能用家庭背景指数替代。'};
 const hits=[];
 for(const [id,g] of Object.entries(fieldLedger.groups)){
  if(!fieldMatch(g.scope,c.scope+' '+whole))continue;
  const specific=fieldMatch(g.scope,whole);
  const scope=g.domain==='market'?(id==='target'?whole:whole+' '+c.subject):(specific?whole:c.scope);
  if(g.avoid&&fieldMatch(g.avoid,scope))continue;
  if(g.domain==='geo'&&!specific&&/MYD11|MOD11A[12]|ST_B10|Sentinel.2|MOD13Q1|SR_B[45]/i.test(whole))continue;
  if(g.domain==='geo'&&/气温|室温|体感温度|水温/.test(v.name))continue;
  const pick=selectedField(g,id,v);
  if(pick)hits.push({id,g,field:pick.field,score:(pick.title?4:0)+(specific?2:0)+(fieldMatch(g.scope,c.subject)?1:0)});
 }
 const hit=hits.sort((a,b)=>b.score-a.score)[0];
 if(hit){
  const {g,field,id}=hit;
  const proof={source:g.source,table:g.table,code:field.code,join:g.join,note:field.note,
   status:field.derive?'derived':'schema',proof:fieldLedger.proof[id]||sourceMap.get(g.source).url};
  const gap=note=>({...proof,status:'gap',note});
  const years=c.time.filter(Boolean);
  if(id==='pisa'){
   if(/大学生|本科生|研究生|幼儿园|小学生/.test(c.subject))return gap('PISA 2022 面向 15 岁在校生，样本不符。');
   if(years.some(y=>y!==2022))return gap('此代码本只对应 2022 年，其他轮次要逐期核对。');
   const codes=c.countries.map(k=>fieldLedger.pisaAliases[k]||k);
   const missing=codes.filter(k=>!fieldLedger.pisaCounts[k]);
   if(missing.length)return gap('这期学生表未查到 '+missing.join('、')+'，需核对参与经济体。');
   if(field.code==='CNT'&&codes.length){
    proof.sample=codes.map(k=>k+' '+fieldLedger.pisaCounts[k]+' 人').join(' · ');
    proof.note+='学生表记录数，未剔除其他列缺失。';
   }
  }
  if(g.start&&years.some(y=>y<g.start||g.end&&y>g.end))return gap('已核时间范围为 '+g.start+(g.end?'–'+g.end+' 年':' 年起')+'，未覆盖全部研究期。');
  if(id==='worldcover'&&years.some(y=>![2020,2021].includes(y))){
   proof.status='proxy';proof.note='仅有 2020、2021 两期。可作基期代理，不能当作研究期实测。';
  }
  if(id==='ghsl'&&years.some(y=>y<1975||y>2030||y%5!==0))proof.status='proxy';
  if(id==='esri'&&(fieldMatch(fieldLedger.limits.geoSummer,c.subject+' '+v.measure)||/不透水/.test(v.name))){
   proof.status='proxy';proof.note='只能作为全年建成区代理，无法反映季内变化。'+proof.note;
  }
  if(g.domain==='market')marketCoverage(proof,id,c);
  if(id==='planet')planetCoverage(proof,c,whole);
  if(id==='art'){
   if(field.code.startsWith('Artists.csv'))proof.table='MoMA 作者表';
   if(field.code.includes('Gender'))proof.table='MoMA Artworks.csv + Artists.csv';
   artCoverage(proof,c);
  }
  return proof;
 }
 const m=metricCode(v,c);
 if(m){
  const diff=fieldMatch(fieldLedger.limits.annualChange,v.name);
  const proof={source:'ext-world-bank-wdi',code:m.id,table:'WDI',note:m.label+'（'+m.unit+'）'+(diff?'。取本年值减上年值，首年和断档不作差。':''),
   join:'经济体 + 年份',status:diff?'derived':'schema',proof:'https://data.worldbank.org/indicator/'+m.id};
  coverage(proof,world,c,diff);
  return proof;
 }
 if(c.wdi&&fieldMatch(fieldLedger.limits.calendar,v.name))return {
  source:'ext-world-bank-wdi',code:'date',table:'WDI',join:'经济体 + 年份',
  proof:'https://datahelpdesk.worldbank.org/knowledgebase/articles/898599-indicator-api-queries',
  note:'取年度记录中的年份，分段按研究设计生成。',status:/段|分组/.test(v.name)?'derived':'schema'};
 return sourcing.schema(v,topics||sourcing.topics(v,c.subject),c.subject,c.time);
}
const proofLabels={schema:'已核字段',derived:'需计算',observed:'有数据',partial:'部分缺失',gap:'范围不符',proxy:'仅作代理',
 documented:'已定位资料',extract:'需从原文提取',choose:'需确定口径',incomplete:'仍缺依据',unresolved:'待补',unchecked:'待核实',filtered:'筛选已排除'};
function probeText(p){
 if(!p)return '';
 return '抽查 '+p.label+'，'+Object.entries(p.counts).map(([k,v])=>k+' 非空 '+v+'/'+p.rows).join('、')+'（'+p.date+'）。仅限该样本。';
}
const proofText=p=>p?[p.table,p.code,p.sample,p.warning,p.note,probeText(p.probe),p.join?'匹配用 '+p.join:''].filter(Boolean).join(' · '):'';
function studyChecks(plan,q,world){
 const context=evidenceContext(q,plan);
 const checks=plan.variables.map(v=>{
  const topics=sourcing.topics(v,context.subject);
  if(sourcing.primary(v,topics)){if(v.mode!=='manual')v.mode='collect';return null}
  if(v.mode==='collect')v.mode='lookup';
  return sourceProof(v,context,world,topics);
 });
 const annual=checks.filter((p,i)=>p?.years&&!fieldMatch(fieldLedger.limits.annualChange,plan.variables[i].name));
 if(annual.length>1){
  const common=annual[0].years.filter(y=>annual.every(p=>p.years.includes(y)));
  for(const p of annual)p.join+='，各列共同有效 '+common.length+' 年';
 }
 return {context,checks};
}
function sourceRecords(proof){
 return proof?.bySource||(proof?.source?[proof]:[]);
}
function proofFor(row,s){
 return (row.proofs||sourceRecords(row.evidence)).find(p=>p.source===s.id)||null;
}
function selectProof(proof,selected){
 if(!selected||!proof)return proof;
 return sourceRecords(proof).find(p=>p.source===selected.id)||null;
}
function checkNote(row){
 const p=row.evidence;
 if(row.own)return '';
 if(!p||row.selected&&p.source!==row.selected.id)return row.selected?'字段与样本范围待核实':'';
 return [proofLabels[p.status],proofText(p)].filter(Boolean).join(' · ');
}


function planningHints(q){
 return Object.entries(fieldLedger.groups).filter(([,g])=>fieldMatch(g.scope,q))
  .slice(0,3).map(([id,g])=>[g.table,g.join,...g.fields.filter(f=>id==='pisa'||fieldMatch(f.match,q)).map(f=>f.code+(f.derive?'（'+f.note+'）':''))]);
}
function reconcileDescriptions(revised,initial,checks){
 // A review of an aggregate extract can contradict the actual microdata dictionary.
 const pisa=checks.filter(p=>p?.source==='rd-pisa'&&p.status==='schema');
 const contains=(pattern)=>pisa.some(p=>pattern.test(p.code));
 const correct=s=>s.replace(/ESCSESCS/ig,'ESCS');
 for(const k of ['question','unit','method','limitation','fallback'])revised[k]=correct(revised[k]);
 revised.steps=revised.steps.map(correct);
 const heat=checks.find(p=>p?.table==='MOD11A2'&&p.status!=='gap');
 const annual=checks.find(p=>p?.source==='geo-esri'&&p.status==='proxy');
 const daily=checks.some(p=>p?.table==='MOD11A1');
 const alignText=text=>{
  if(heat&&!daily)text=text.replace(/MOD11A1/gi,'MOD11A2');
  if(annual)text=text.replace(/建成区(?:比例|占比)?(?:无匹配来源|仍有缺口|没有匹配来源|暂缺|无匹配数据库)[^。；]*/g,'建成区可用 Esri 年度分类第 7 类作代理，另核对季内差异');
  return text.replace(/(?:现有)?试取(?:尚不能形成可直接计算的表|未取得可直接计算的数据)[，；]/g,'');
 };
 revised.steps=revised.steps.map(alignText);
 for(const k of ['method','limitation','fallback'])revised[k]=alignText(revised[k]);
 if(checks.some(p=>p?.table==='NASA PS'&&p.code.includes('pl_rade')&&p.code.includes('pl_bmasse'))){
  revised.steps=revised.steps.map(s=>/取|下载|导出/.test(s)&&/半径/.test(s)&&!/质量/.test(s)?s.replace(/半径/,'半径、质量及其来源'):s);
 }
 if(!pisa.length)return;
 const narrative=[revised.method,...revised.steps,revised.limitation,revised.fallback].join('。');
 const contradiction=/缺少?|没有|未(?:含|提供|公开|找到)|(?:无法|未能|难以)(?:获取|取得|获得|提供)|若能取得|如补得/.test(narrative)&&
  /性别|学校(?:编号|标识|代码)|抽样权重|重复权重|ST004D01T|CNTSCHID|W_FST/i.test(narrative);
 if(!contradiction)return;
 // Fall back to the original design only when the disputed field exists in the same table.
 const unavailable=s=>/(?:资料|材料|数据|报告|表|公开|学生级).{0,18}(?:缺少?|没有|未提供|不含|未公开|无法获取|无法取得).{0,22}(?:性别|权重|学校标识)|(?:性别|权重|学校标识).{0,8}(?:不公开|不可得|未公开|无法取得)|若能取得|如补得|另行抽样|按校抽样|抽样权重.{0,10}缺口/.test(s);
 const matching=s=>unavailable(s)&&((/性别/.test(s)&&contains(/ST004/))||(/权重|按校抽样/.test(s)&&contains(/W_FST/))||(/学校/.test(s)&&contains(/CNTSCH/)));
 if(!matching(narrative))return;
 const valid=initial.steps.filter(s=>!unavailable(s)).map(correct);
 const codes=[...new Set(pisa.map(p=>p.code))];
 const pair=contains(/ESCS/)&&contains(/PV1MATH/);
 const sampling=contains(/W_FST/);
 revised.steps=['下载 PISA 2022 学生表，取 '+codes.join('、')+'。','按 CNT 筛选经济体，检查学生编号、缺失编码和样本量。',
  ...(pair&&sampling?['每个数学似真值分别用最终权重估计，按 80 个重复权重计算抽样方差，再合并结果。']:valid.slice(-2))];
 revised.method=unavailable(initial.method)?'在同一学生表上按指定分组和控制变量估计，分别报告估计值与不确定性。':correct(initial.method);
 revised.limitation='代码本确认字段存在。有效样本量取决于各列共同非缺失的记录，横截面关联不能证明因果。';
 revised.fallback='若有效样本不足，按经济体披露缺失情况，缩小比较范围。';
}


function verifiedMeasure(v,p){
 if(!p||p.status==='gap')return v.measure;
 if(/^MOD11A[12]$/.test(p.table)&&!/0[.]02/.test(v.measure)){
  const celsius=/℃|°C|摄氏/i.test(v.measure);
  const when=p.table==='MOD11A2'?'8 天合成':'逐日';
  const conversion='原始值 × 0.02'+(celsius?' − 273.15 得 °C':' 得 K');
  const description=v.measure.replace(/(?:[（(](?:°C|℃)\s*=.+?[)）])|(?:[（(]K[）)])/g,'');
  return description.replace(/[。.]$/,'')+'。'+when+'像元按质量标记筛选，'+conversion+'。';
 }
 return v.measure;
}
