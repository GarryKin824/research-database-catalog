const sourceMap=new Map(DB.sources.map(s=>[s.id,s]));
const measures=new Map(DB.measures.map(m=>[m.id,m]));
const conceptMap=new Map(DB.concepts.map(m=>[m.id,m]));
const countryNames=DB.countries;
const today=new Date(), thisYear=Math.max(today.getFullYear(),+DB.date.slice(0,4));
const localDate=[thisYear,String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-');
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
const key=s=>norm(s).replace(/[\s()（）,，/&、_.–—-]/g,'');
const star=s=>key(s).replace(/[“”‘’?？!！。]/g,'');
const reQuote=s=>s.replace(/[.*+?^`${}()|[\]\\]/g,'\\$&');
const tokens=s=>new Set(norm(s).match(/[a-z0-9]+(?:[-_.][a-z0-9]+)*/g)||[]);
function matchesText(query,word,tokenized){
 if(!word)return false;
 if(/^[a-z0-9]+$/.test(word)&&word.length<=5)return tokenized.has(word);
 return query.includes(word);
}
function dictRows(items,words){
 return items.map(row=>[row,[...new Set(words(row).map(norm).filter(w=>w.length>1))].sort((a,b)=>b.length-a.length)]);
}
const conceptList=dictRows(DB.concepts,t=>[t.label,...t.words]);
const metricList=dictRows(DB.measures,m=>[m.label,m.original,m.id,...m.words]);
const countryList=dictRows(Object.keys(countryNames),k=>[countryNames[k],DB.english[k],k,...({
 CHN:['中国大陆','我国','咱们国家','国内','全国','中国人','中国的','中国和','中国与','中国比','china'],
 USA:['美利坚','美国人','美國','united states','usa'],GBR:['英國','united kingdom','britain'],KOR:['南韩','韩国人','南朝鲜','south korea'],JPN:['日本人','日本的'],HKG:['香港'],MAC:['澳门'],WLD:['全球','全世界','全球平均','world'],RUS:['俄国'],DEU:['德国人'],IND:['印度人'],FRA:['法国人']
 }[k]||[])]);
const sourceInfo=DB.sources.map(s=>{
 const name=norm(s.name),words=[s.name,s.full,s.id,...s.tags].filter(Boolean).map(norm);
 const main=words.join(' '),broad=norm([main,s.subject,s.scope,s.lang,s.status,s.kind].join(' '));
 return {s,name,words,main,broad,broadTokens:tokens(broad),mainTokens:tokens(main)};
});
function detect(q,rows,max=8){
 const text=norm(q),tk=tokens(text),all=[];
 for(const [item,words] of rows){
  let found;
  for(const w of words){
   if(!matchesText(text,w,tk))continue;
   const pos=text.indexOf(w);
   if(pos<0)continue;
   if(!found||w.length>found.word.length||w.length===found.word.length&&pos<found.pos)found={item,word:w,pos,end:pos+w.length};
  }
  if(found)all.push(found);
 }
 const out=[];
 all.sort((a,b)=>b.word.length-a.word.length||a.pos-b.pos);
 for(const r of all)if(!out.some(x=>r.pos>=x.pos&&r.end<=x.end))out.push(r);
 return out.sort((a,b)=>a.pos-b.pos).slice(0,max);
}
function places(q){
 let t=norm(q).replace(/(?:国内生产总值|世界银行|world bank|worldcover|dynamic world)/gi,' ').replace(/中国香港/g,'香港').replace(/中国澳门/g,'澳门');
 for(const [re,val] of [[/中美两国|中美(?!洲|国)/g,'中国和美国'],[/中日(?!期|本)/g,'中国和日本'],[/中韩(?!国)/g,'中国和韩国'],[/日韩/g,'日本和韩国'],[/中印/g,'中国和印度'],[/中英(?!文)/g,'中国和英国'],[/美日/g,'美国和日本'],[/中法/g,'中国和法国'],[/中德/g,'中国和德国'],[/美英/g,'美国和英国']])t=t.replace(re,val);
 return [...new Set(detect(t,countryList,6).map(x=>x.item))];
}
const localPattern=/厦门|厦大|思明|鼓浪屿|具体城市|城市之间|各城市|各个城市|地级市|城市层面|省级|各省|各市|省份|市级|县级|省会|北京|上海|广州|深圳|福州|泉州|杭州|武汉|成都|南京|重庆|西安|福建|浙江|广东|江西|河南|湖南|江苏|山东|海南|苏州|纽约市|东京|伦敦|巴黎|南昌|中国城市|各县|县域|本地|中小城市|一线城市|长三角|珠三角|城市的|城市中|城市里|城市间|[\u4e00-\u9fa5]{2}[省县区市](?:的|每|历年|有多少|近年|过去|长期|近年来|统计|人口|人均)/;
const chinaCity=/厦门|xiamen|鹭岛|思明|鼓浪屿|厦大/i;
function period(q){
 const s=norm(q).replace(/[年至～~—–]/g,x=>x==='年'?'年':'-');
 const ys=[...s.matchAll(/(?:^|[^\d])((?:18|19|20|21)\d{2})(?!\d)/g)].map(m=>+m[1]);
 if(ys.length>=2)return [ys[0],ys[1]];
 if(ys.length===1){
  if(new RegExp(ys[0]+'年?(以来|起|之后|后|开始|至今|-([今现]|$))').test(s))return [ys[0],null];
  if(new RegExp(ys[0]+'年?(之前|前|为止|以前)').test(s)||s.includes('截至'))return [null,ys[0]];
  return [ys[0],ys[0]];
 }
 const n=s.match(/(?:最近|近|过去|过去的|这|前)(\d{1,2}|五十|四十|三十|二十|十五|十|五|三|两|一)年/);
 if(n){
  const span=Number(n[1])||({'五十':50,'四十':40,'三十':30,'二十':20,'十五':15,'十':10,'五':5,'三':3,'两':2,'一':1})[n[1]];
  return [thisYear-span,thisYear-1];
 }
 if(s.includes('去年'))return [thisYear-1,thisYear-1];
 if(s.includes('今年'))return [thisYear,thisYear];
 return [null,null];
}
const isPublic=s=>s.kind==='公开';
const expired=s=>!!(s.until&&s.until<localDate);
function accessMatches(s,filter){
 if(!filter||filter==='all')return true;
 if(filter==='public')return isPublic(s);
 if(filter==='campus')return s.kind==='馆藏';
 if(filter==='trial')return s.status==='试用'&&!expired(s);
 if(filter==='apply')return ['需申请','需注册'].includes(s.kind);
 return true;
}
function sourceSearch(q='',filter='',exact=false){
 const query=norm(q),words=query.split(/\s+/).filter(Boolean),ids=new Map();
 if(!exact&&query)for(const item of [...fieldConcepts(query),...detect(query,conceptList).map(x=>x.item).filter(t=>sourcing.eligible(t,query,query))])
  item.sources.forEach((id,i)=>ids.set(id,Math.max(ids.get(id)||0,23-i)));
 const exactIds=sourcing.resolve(query);
 const standalone=exactIds.length&&/^[a-z0-9_-]+$/.test(query);
 const scored=[];
 for(const a of sourceInfo){
  const {s,name,main,mainTokens,broad,broadTokens}=a;
  if(!accessMatches(s,filter)||standalone&&!exactIds.includes(s.id))continue;
  let points=ids.get(s.id)||0;
  if(!query)points=1;
  else if(exactIds.includes(s.id)||s.id===query||name===query)points=200;
  else if(a.words.includes(query))points=150;
  else if(name.startsWith(query)&&matchesText(name,query,tokens(name)))points=122;
  else if(words.every(w=>matchesText(main,w,mainTokens)))points=100;
  else if(!exact&&words.every(w=>matchesText(broad,w,broadTokens)))points=70;
  else if(!exact&&query.length>=4&&key(main).includes(key(query))&&key(query))points=45;
  if(!points)continue;
  if(query&&!expired(s)&&s.status==='正式')points+=2;
  if(query&&s.id==='13543612'&&/^(知网|中国知网|cnki)$/.test(query))points+=40;
  if(query&&s.id==='13543632'&&/^(wos|web of science)$/.test(query))points+=40;
  scored.push({s,points});
 }
 return scored.sort((a,b)=>b.points-a.points||a.s.name.localeCompare(b.s.name,'zh-CN')).map(x=>x.s);
}
const aliasList=dictRows(DB.sources,s=>[s.name,...s.tags.filter(v=>/^(?:[A-Z][A-Z0-9-]{2,9}|知网|中国知网|国泰安|北大法宝|中国家庭追踪调查|中国综合社会调查|Web of Science|世界银行|国家统计局)$/.test(v)&&!/^(?:GDP|CPI|PM25|AI|WOSRI|SCI|CSSCI|DOI|NLP|SSCI|CNKI|IEEE|WHO|GHCN)$/.test(v))].concat(({
 '13543612':['CNKI'],'13543632':['WOS'],'14688595':['IEEE'],'rd-cfps':['CFPS'],'rd-chfs':['CHFS'],'rd-cgss':['CGSS'],'rd-pisa':['PISA'],'rd-charls':['CHARLS'],'tech-oa':['OpenAlex'],'tech-cr':['Crossref'],'tech-arxiv':['arXiv'],'rd-pubmed':['PubMed'],'rd-who':['WHO'],'archive-art':['MoMA'],'geo-ghcn':['GHCN'],'tech-nasa':['NASA 系外行星']
 })[s.id]||[]));
function infer(q,only=false){
 q=norm(q).slice(0,12000);
 const named=detect(q,aliasList,8).map(r=>r.item);
 const loc=places(q);
 const range=period(q),matches=detect(q,metricList,6);
 let subjects=sourcing.distinct([...fieldConcepts(q),...detect(q,conceptList,9).map(x=>x.item).filter(t=>sourcing.eligible(t,q,q))]);
 subjects=sourcing.distinct([...subjects,...DB.concepts.filter(t=>!subjects.some(x=>x.id===t.id)&&sourcing.eligible(t,q,q)&&sourcing.signal(t,q,q))]);
 const has=id=>subjects.some(x=>x.id===id);
 const add=id=>{if(!has(id)&&conceptMap.has(id))subjects.push(conceptMap.get(id))};
 if((has('geo-lst')||has('geo-sst'))&&!/气温|气象|air temperature/i.test(q))subjects=subjects.filter(t=>t.id!=='geo-temp');
 if(subjects.some(t=>['rate','meeting','shock','expect'].includes(t.id))&&!/国内政策|中国政策|国务院|政策法规/.test(q))subjects=subjects.filter(t=>t.id!=='rd-policy');
 if(/男[女生]|男女|男女之间|男女生|男的.*女的|女[人性].*男[人性]|男[人性].*女[人性]|性别差/.test(q)&&/寿命|活.*久|长寿/.test(q)){
  matches.splice(0,matches.length,...['SP.DYN.LE00.FE.IN','SP.DYN.LE00.MA.IN'].map(id=>({item:measures.get(id)})));
 }
 if(/寿命|活得.{0,2}[长久]|长寿/.test(q)){
  const female=/女性|女生|女人|男女|女的|男性.*女/.test(q),male=/男性|男生|男人|男女|男的|女性.*男/.test(q);
  if(female||male)matches.splice(0,matches.length,...[...(female?['SP.DYN.LE00.FE.IN']:[]),...(male?['SP.DYN.LE00.MA.IN']:[])].map(id=>({item:measures.get(id)})));
  else if(!matches.length)matches.push({item:measures.get('SP.DYN.LE00.IN')});
 }
 if(!matches.length&&/人口/.test(q)&&!/户籍|密度|老龄|年龄|流动|城乡|外来|性别|教育|迁|出生|素质|结构|青少年|就业|失业/.test(q))matches.push({item:measures.get('SP.POP.TOTL')});
 if(/家庭.*(条件|背景|经济)|家里.*(钱|富|穷)|家境/.test(q))add('rd-ses');
 if(/生育意愿|想生|想不想生|愿意生/.test(q))add('social-fertility');
 if(/睡眠|熬夜|睡觉|晚睡/.test(q))add('social-sleep');
 if(/气温|变暖|夏天|气候|高温|天气|热天|热了|变热|更热|凉快|夏季|气候变化/.test(q)&&!has('geo-sst')&&(!has('geo-lst')||/气温|气象/.test(q)))add('geo-temp');
 if(/海平面|验潮/.test(q))add('geo-level');
 if(/雨量|下雨|降雨|降水|雨天|雨季|雨日|暴雨/.test(q))add('geo-rain');
 if(/世界银行|世界发展指标/.test(q)&&!named.some(s=>s.id==='ext-world-bank-wdi'))named.unshift(sourceMap.get('ext-world-bank-wdi'));
 if(localPattern.test(q)&&/gdp|生产总值/.test(q)){subjects=subjects.filter(x=>x.id!=='rd-macro');add('rd-citygdp')}
 if(/(^|[^a-z])pm[.]?2[.]?5|雾霾/.test(q))add('geo-pm');
 if(/学生|孩子|儿童/.test(q)&&/分数|考试|成绩|学业/.test(q))add('rd-pisa-score');
 if(/ai|人工智能|大模型|生成式|chatgpt/i.test(q)&&/使用|工具|影响|依赖|学习|写作|辅助/.test(q)){
  subjects=subjects.filter(t=>!['tech-mlset','tech-corpus'].includes(t.id));add('ai-use');
 }
 if(/更多|提高|提高了|改变|影响|关系|是否|有没有|为什么|更容易|有关|效果|会不会|会让|导致|能否|是否让|差距|相关|越.*越|如何/.test(q)&&/学生|本科生|大学生|老师/.test(q)&&subjects.length>1)subjects=subjects.filter(x=>x.id!=='social-students');
 const metrics=[...new Set(matches.map(x=>x.item.id))];
 const common=/过去|近|年|比较|变化|趋势|逐|越来越|上升|下降|差距|何时|谁|有关|多少|长|增长|更|关系|涨|降|高|越|最|现在|从|是|数据|历|最大|之间|统计|国家|匹配/;
 const scope=localPattern.test(q)||new RegExp(DB.terms.unmatchedScope).test(q)||new RegExp(DB.terms.xm).test(q)||/每月|按月|季度|逐日|日度|个人|个体|公司|企业|大学生|中学生|家庭|学生|青少年|受访者|调查问卷|微观|居民|儿童身高|同学|样本|生育意愿|投资回报|小学生/.test(q);
 const options={query:q,scope,range,loc,named,metrics,subjects,publicOnly:only||/只[看用要能选找]*公开|不要校内|不需要登录|不用登录|仅[看用]*公开|不用申请/.test(q)};
 let kind='',mode='',threshold;
 const xmlocal=chinaCity.test(q)&&!/(?:上海|北京|深圳|福州|广州|泉州|海南|杭州|汕头|青岛|珠海|广东|宁波|台湾|香港|全国|三亚|福州市)/.test(q);
 if(xmlocal&&!/小时|预测|明天|今天|本周|预报|哪一天|什么时候入夏|这周/.test(q)){
  if(has('geo-level')&&!/逐日|逐月|潮差|每月|海温|潮汐|台风|风暴/.test(q))kind='sea';
  else if((has('geo-rain')||has('geo-temp'))&&!has('geo-lst')){
   kind='weather';
   mode=has('geo-rain')?(/多少天|天数|雨天|雨日|几天|暴雨|大雨|次数|频繁|越来越多天|下雨天/.test(q)?'wet':'mm'):
     /最高气温|高温天|高温日|酷暑/.test(q)?'hot':/夏|热天|天数|超过|几天|天更热|热的天|[1-3]\d\s*°?c|[1-3]\d度/.test(q)?'warm':'avg';
   const m=q.match(/(\d{1,2}(?:\.\d+)?)\s*(?:°c|度|毫米|mm)/i);
   threshold=m?Number(m[1]):mode==='wet'?(/暴雨/.test(q)?50:/大雨/.test(q)?25:1):mode==='hot'?35:25;
  }
 }
 if(/系外行星|太阳系外行星|exoplanet/.test(q)&&!/质量|轨道|宜居|半径|大小|重力|最远|最大的|生命|文明/.test(q))kind='planet';
 if(/moma|纽约现代艺术博物馆|纽约现代美术馆/.test(q)&&!/作者|艺术家|国籍|创作年份|性别|创作年代|画家|女性/.test(q))kind='museum';
 if(!kind&&metrics.length&&!scope&&(common.test(q)||loc.length||metrics.length>1||q.length<18))kind='world';
 const humanScale=/幸福|快乐|满意|社会信任|通勤|睡眠|焦虑|心理|教育程度|学历|气候|问卷|小时|分数|考试|工资|薪资|阅读|房价|房租|成绩|社交媒体|刷手机|论文引用|文献综述|民调|运动|上网时间|青年就业压力|找工作难/.test(q);
 if(kind==='world'&&humanScale&&metrics.length<2)kind='';
 if(kind==='world'&&/地区差距|家庭收入|寿命长短与|国家内部|乡村|失业人数|下岗|个人收入|可支配收入/.test(q)&&metrics.length===1)kind='';
 const region=regionalIntent(q,range);
 if(region){kind=region.kind;Object.assign(options,region)}
 else if((kind==='weather'||kind==='sea')&&(/哪个月|几月|各月|每月|按月|逐月|月份|影响|导致|相关|关系|为什么|预测|海温|逐时|哪个区|各区|地表温度|热岛|体感温度|台风|风暴/.test(q)||has('geo-rain')&&has('geo-temp')||new RegExp(DB.terms.other).test(q)))kind='';
 if(kind==='world'&&metrics.length===1&&new RegExp(DB.terms.cause).test(q)&&!/为什么|原因/.test(q))kind='';
 if(kind==='world'&&metrics.length===1&&/与|有关|和.*关系|对.*影响|两个|是否影响|以及|相比|干预/.test(q)&&loc.length<2&&!/地区之间|国家之间|变化与趋势/.test(q))kind='';
 if(kind==='world'&&new RegExp(DB.terms.air).test(q)&&!/pm[.]?2[.]?5/.test(q))kind='';
 if(only==='sources'||paperOnly(q)||q.length>300||/数据源|数据库|数据在哪|怎么拿|哪里能|从哪找|哪些数据|哪里找|去哪找|哪个库|论文摘要|变量定义|哪些库|怎么做研究|我想找数据/.test(q))kind='';
 return {...options,kind,mode,threshold};
}
