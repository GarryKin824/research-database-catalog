// Additional public series for the browser. All destinations are editorial, never model URLs.
const webData=[
 ['fed-calendar','美联储 FOMC 日历','https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm',
  '逐次会议的日期、声明和纪要。早期记录见历史档案。',['FOMC','美联储议息会议','联邦公开市场委员会']],
 ['sf-surprise','旧金山联储 · 政策意外','https://www.frbsf.org/research-and-insights/data-and-indicators/monetary-policy-surprises/',
  'FOMC 公告前后 30 分钟的期货利率变动构成的意外指标。可下载原始和正交化序列，单位为基点。',['Monetary Policy Surprises','FRBSF']],
 ['sf-usmpd','旧金山联储 USMPD','https://www.frbsf.org/research-and-insights/data-and-indicators/us-monetary-policy-event-study-database/',
  '按声明、记者会等事件区分高频价格和利率变动，提供数据和构造意外指标的代码。',['USMPD','美国货币政策事件数据库']],
 ['french-ind','Kenneth French 数据库','https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/data_library.html',
  'Industry Portfolios 提供按 SIC 分组的美国行业收益，含日频表。行业口径与 GICS 不同。',['French Data Library','行业组合','Industry Portfolios']],
 ['cboe-vix','Cboe · VIX 历史数据','https://www.cboe.com/tradable-products/vix/vix-historical-data/',
  'VIX 指数的历史日值及相关波动率指数。',['Cboe','VIX']]
].map(([id,name,url,scope,tags])=>({id,name,url,scope,tags,kind:'公开',subject:'经济金融'}));
DB.sources.push(...webData);
const usPolicy=/美国|美联储|联邦基金|fomc|federal funds|\bfed\b|usmpd/i;
const usMarket=/美国|美股|标普|道琼斯|纳斯达克|s&p|crsp|us stocks|industry portfolios/i;
// Match a field independently of the other fields in a study. Context narrows the market.
// Each route documents what can actually be obtained and which transformation is still needed.
const fieldPaths=[
 {id:'shock',label:'货币政策意外',scope:usPolicy,words:['政策意外','意外冲击','意外成分','政策惊喜','超预期调息','货币政策冲击','monetary policy surprise','usmpd'],
  sources:['sf-surprise','sf-usmpd'],metric:'公告窗口内的意外利率变动',hint:'按公告日期下载意外指标，核对时间窗和单位。'},
 {id:'rate',label:'联邦基金目标利率',scope:usPolicy,words:['加息','降息','利率决议','调息','政策方向','政策利率','目标利率','目标区间','利率调整','联邦基金利率目标','dfedtaru','federal funds target'],
  sources:['ext-fred','fed-calendar'],metric:'目标区间上限的变化（基点）',hint:'对照声明记录调整前后的利率，分开记录公告日和生效日。'},
 {id:'meeting',label:'FOMC 会议日期',scope:usPolicy,words:['议息会议','会议日期','会议日','公告日期','决议日','事件日','fomc','货币政策声明'],
  sources:['fed-calendar','sf-usmpd'],metric:'声明发布日期与时刻',hint:'逐次核对声明发布日期，单独标明临时会议。'},
 {id:'vol',label:'VIX 指数',scope:/\bvix(?:cls)?\b|恐慌指数/i,words:['vix','vixcls','恐慌指数'],
  sources:['cboe-vix','ext-fred'],metric:'VIX 每日收盘值',hint:'取每日收盘值，核对时区和缺失日期。'},
 {id:'sp',label:'标普 500 指数',scope:usMarket,words:['标普500','标普 500','标普指数','s&p 500','sp500','s&p500'],
  sources:['ext-fred','13542752'],metric:'指数收盘值，收益率另算',hint:'先确认是价格指数还是含分红的总回报指数。'},
 {id:'stock',label:'美股行业收益',scope:usMarket,words:['行业收益','板块收益','行业指数','板块指数','各板块','板块波动','行业波动','板块回报','行业回报','行业组合','美股收益','股票收益率','股票回报','日收益率','行业股票','sector returns','industry portfolios'],
  sources:['13542752','french-ind'],metric:'行业组合日收益，可按窗口计算波动率',hint:'统一行业分类和权重，按日整理收益率，再按研究窗口计算。'}
];
function pathsFor(text,context=text){
 const q=norm(text),all=q+' '+norm(context),tk=tokens(q);
 return fieldPaths.filter(t=>t.scope.test(all)&&t.words.some(w=>matchesText(q,w,tk)));
}
function forField(t,text){
 if(t.id==='stock'){
  const item=/gics/i.test(text)?{...t,sources:['13542752']}:t;
  return /波动率|波动性/.test(text)?{...item,label:'行业波动率',metric:'按窗口计算行业日收益率的标准差',mode:'calculate'}:item;
 }
 if(t.id==='meeting'&&/加息|降息|调息/i.test(text))return {...t,sources:['fed-calendar','ext-fred']};
 return t;
}
function fieldConcepts(q){
 const paths=pathsFor(q);
 return paths.filter(t=>t.id!=='meeting'||!paths.some(x=>['rate','shock'].includes(x.id))||/会议日|公告日|事件日/.test(q))
   .map(t=>forField(t,q));
}
function fieldPath(v,question){
 const title=pathsFor(v.name,question+' '+v.measure);
 const details=pathsFor([v.measure,...v.terms].join(' '),question);
 // Event coding and shock series have different units. Never substitute one for the other.
 const dateField=/公告日|决议日|日期|事件日|事件时间|会议日|公布时间|时间戳/.test(v.name);
 const t=(dateField&&[...title,...details].find(t=>t.id==='meeting'))||
  title[0]||details.find(t=>t.id!=='meeting')||details.find(t=>dateField&&t.id==='meeting');
 return t?forField(t,v.name+' '+v.measure+' '+question):null;
}
function fieldAccess(path,s){
 if(!path||!path.sources.includes(s.id))return null;
 const series={rate:['DFEDTARU','上限日值，核对生效日'],vol:['VIXCLS','每日收盘值'],sp:['SP500','近十年收盘值，不含分红'],meeting:['DFEDTARU','按声明核对生效日']};
 if(s.id==='ext-fred'&&series[path.id]){
  const [code,note]=series[path.id];
  return {name:'FRED · '+code,url:'https://fred.stlouisfed.org/series/'+code,note};
 }
 if(s.id==='13542752'&&path.id==='stock'&&path.sources.length===1)return {note:'日收益需另配历史 GICS 分类，按授权范围核对'};
 if(s.id==='13542752')return {note:path.id==='sp'?'核对指数口径及授权范围':'取日收益自行分组，另核对历史行业分类和授权'};
 if(s.id==='french-ind')return {note:'Industry Portfolios 日表，按 SIC 分组'};
 if(s.id==='fed-calendar')return {note:'声明及公告日',archive:'https://www.federalreserve.gov/monetarypolicy/fomc_historical.htm'};
 if(s.id==='sf-surprise')return {note:'下载 Excel，按公告日匹配'};
 if(s.id==='sf-usmpd')return {note:'按事件类型区分时间窗'};
 return null;
}
