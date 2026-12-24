// Explicit routes and the broader subject vocabulary are shared with the Skill.
const fieldPaths=DB.routing.paths;
function fieldContains(text,word){
 if(!text.includes(word))return false;
 if(!/[a-z0-9]/.test(word))return true;
 const left=/^[a-z0-9]/.test(word)?'(?:^|[^a-z0-9])':'';
 const right=/[a-z0-9]$/.test(word)?'(?![a-z0-9])':'';
 return new RegExp(left+reQuote(word)+right).test(text);
}
function pathsFor(text,context=text){
 const q=norm(text);
 return fieldPaths.filter(t=>sourcing.eligible(t,q,context)&&([t.label,...t.words].some(w=>fieldContains(q,norm(w)))||sourcing.signal(t,q,context)));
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
 const paths=sourcing.distinct(pathsFor(q));
 return paths.filter(t=>t.id!=='meeting'||!paths.some(x=>['rate','shock','expect'].includes(x.id))||/会议日|公告日|事件日/.test(q))
   .map(t=>forField(t,q));
}
function fieldPath(v,question){
 const text=v.name+' '+v.measure;
 const title=pathsFor(v.name,question+' '+v.measure).filter(t=>sourcing.eligible(t,text,question));
 const details=pathsFor([v.measure,...(v.terms||[])].join(' '),question+' '+v.name).filter(t=>sourcing.eligible(t,text,question));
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
 if(path.notes?.[s.id])return {note:path.notes[s.id]};
 if(s.id==='13542752'&&path.id==='stock'&&path.sources.length===1)return {note:'日收益需另配历史 GICS 分类，按授权范围核对'};
 if(s.id==='13542752')return {note:path.id==='sp'?'核对指数口径及授权范围':'取日收益自行分组，另核对历史行业分类和授权'};
 if(s.id==='french-ind')return {note:'Industry Portfolios 日表，按 SIC 分组'};
 if(s.id==='fed-calendar')return {note:'声明及公告日',archive:'https://www.federalreserve.gov/monetarypolicy/fomc_historical.htm'};
 if(s.id==='sf-surprise')return {note:'下载 Excel，按公告日匹配'};
 if(s.id==='sf-usmpd')return {note:'按事件类型区分时间窗'};
 return path.hint?{note:path.hint}:null;
}
