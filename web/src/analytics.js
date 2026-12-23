let obs;
async function loadSeries(){
 if(!obs){
  const input=$('observations').textContent.trim();
  obs=(async()=>{
   if(typeof DecompressionStream==='undefined')throw new Error('请使用支持数据解压的新版浏览器');
   let arr;
   if(input)arr=Uint8Array.from(atob(input),x=>x.charCodeAt(0));
   else{
    const response=await fetch(new URL('series.bin',location.href),{mode:'same-origin',referrerPolicy:'no-referrer'});
    if(!response.ok)throw new Error('数据未载入');
    arr=await response.arrayBuffer();
   }
   const stream=new Blob([arr]).stream().pipeThrough(new DecompressionStream('gzip'));
   return new Response(stream).json();
  })().catch(e=>{obs=null;throw e});
 }
 return obs;
}
const valid=n=>typeof n==='number'&&Number.isFinite(n);
const fmt=(n,p=2)=>valid(n)?n.toLocaleString('zh-CN',{maximumFractionDigits:p}):'—';
function amount(n,u='',p=2){
 if(!valid(n))return '—';
 let scale=Math.abs(n)>=1e12?1e12:Math.abs(n)>=1e8?1e8:Math.abs(n)>=1e5?1e4:1;
 const t=scale===1?'':scale===1e12?'万亿':scale===1e8?'亿':'万';
 return fmt(n/scale,p)+t+u;
}
const deltaUnit=u=>u==='%'?' 个百分点':u==='‰'?' 个千分点':u;
const sum=nums=>nums.reduce((a,b)=>a+b,0);
const mean=nums=>nums.length?sum(nums)/nums.length:null;
const spanText=(x,y)=>x===y?String(x):x+'–'+y;
const delta=(a,b,u)=>!valid(a)||!valid(b)?'数据不足':Math.abs(b-a)<.00001?'基本持平':(b>a?'增加':'减少')+' '+amount(Math.abs(b-a),deltaUnit(u));
function correlate(pairs){
 const xs=pairs.map(e=>e[0]),ys=pairs.map(e=>e[1]);
 const mx=mean(xs),my=mean(ys);let xy=0,xx=0,yy=0;
 for(const [x,y] of pairs){xy+=(x-mx)*(y-my);xx+=(x-mx)**2;yy+=(y-my)**2}
 return {n:pairs.length,r:xx&&yy&&pairs.length>=3?Math.max(-1,Math.min(1,xy/Math.sqrt(xx*yy))):null,slope:xx>0?xy/xx:null};
}
function assocText(pairs,context=''){
 const {n,r}=correlate(pairs);
 if(r===null)return '有效配对太少，或某一项没有变化，无法计算相关系数。';
 const v=Math.abs(r);
 return `${context}${n} 个配对观测中，${v<.1?'线性关系很弱':(r>0?'呈正相关':'呈负相关')}（r = ${fmt(r,3)}）。`;
}
function rangeOf(years,req,latest=undefined,start=undefined){
 let left=req[0]??start??years[0],right=req[1]??latest??years.at(-1);
 if(req[0]==null&&req[1]!=null&&left>right)left=Math.min(years[0],right);
 if(req[1]==null&&req[0]!=null&&left>right)right=Math.max(years.at(-1),left);
 const xs=years.filter(y=>y>=left&&y<=right);
 return {left,right,xs};
}
function baseReport(a,name,unit,url,owner,sourceIds,years,opts,defaults={}){
 const request=[opts.start??a.range[0],opts.end??a.range[1]];
 const {left,right,xs}=rangeOf(years,request,defaults.end,defaults.start);
 const limits={start:years[0],end:years.at(-1)};
 const note=[];
 if(left>right)note.push('开始年份应早于或等于结束年份。');
 else if(xs.length&&(left<limits.start||right>limits.end))note.push(`请求 ${spanText(left,right)} 年，现有记录覆盖 ${spanText(...Object.values(limits))} 年。`);
 return {name,unit,url,owner,sourceIds,kind:a.kind,left,right,xs,limits,note,shape:'line',rows:[],keys:[],labels:[],lines:[],refs:[],foot:''};
}
function unavailable(r,reason){
 r.empty=true;r.head=reason||'这个范围内没有可用记录。';
 r.message=r.left>r.right?'请调整时间范围。':`当前数据范围为 ${r.limits.start}–${r.limits.end} 年。`;
 return r;
}
function summarizeTrend(r){
 const list=r.points.filter(x=>valid(x[1]));
 if(!list.length)return unavailable(r,'所选年份没有足够完整的数据。');
 const [x,y]=list[0],[z,w]=list.at(-1);
 if(list.length===1){
  r.head=`${x} 年为 ${amount(y,r.unit)}。`;
  r.message='只有一个有效年份，不能判断变化方向。';return r;
 }
 if(list.length<7){
  r.head=`从 ${x} 年的 ${amount(y,r.unit)} 到 ${z} 年的 ${amount(w,r.unit)}，${delta(y,w,r.unit)}。`;
  r.message=`共 ${list.length} 个有数据的年份。`;return r;
 }
 const n=Math.min(10,Math.floor(list.length/3));
 const first=list.slice(0,n),last=list.slice(-n);
 const v=mean(first.map(a=>a[1])),u=mean(last.map(a=>a[1]));
 const p=spanText(first[0][0],first.at(-1)[0]),q=spanText(last[0][0],last.at(-1)[0]);
 r.head=`${q} 年平均${amount(u,r.unit,2)}，比 ${p} 年${delta(v,u,r.unit)}。`;
 r.message=`取最早和最近各 ${n} 个有效年份，均值分别为 ${amount(v,r.unit)} 和 ${amount(u,r.unit)}。`;
 return r;
}
function climateReport(a,o,data){
 const set=data.weather,rows=set.rows,years=rows.map(x=>x.year);
 const mode=o.mode??a.mode;
 const items={warm:['日均气温达标天数','天','t',25],hot:['日最高气温达标天数','天','h',35],avg:['年平均气温','°C','t',0],wet:['降水达标天数','天','p',1],mm:['年降水量','毫米','p',0]};
 const [label,unit,field,def]=items[mode];
 const cuts=mode==='warm'?seq(15,36):mode==='hot'?seq(25,41):mode==='wet'?[.1,1,5,10,25,50,100]:[];
 const cut=o.cut??(mode===a.mode?a.threshold:def);
 const title=cuts.length?`${mode==='hot'?'日最高气温':mode==='warm'?'日均气温':'日降水量'} ≥ ${cut}${mode==='wet'?' 毫米':'°C'} 的天数`:label;
 const r=baseReport(a,'厦门站 · '+title,unit,set.url,'NOAA · GHCN-Daily', ['geo-ghcn','public-climate','geo-cma'],years,o,{start:1981,end:years.at(-1)-1});
 Object.assign(r,{cuts,cut,mode,modes:Object.entries(items).map(([key,v])=>[key,v[0]])});
 r.foot='厦门站 CHM00059134，记录至 '+set.end+'。';
 if(mode==='warm')r.foot+='这里用暖热日数反映夏季体感时长，不对应气象学入夏、出夏日期。';
 if(mode==='avg'||mode==='warm')r.foot+='2013 年起日均温改用逐时数据均值，跨期比较会受观测口径变化影响。';
 if(!r.xs.length)return unavailable(r);
 if(cuts.length&&!cuts.includes(cut))return unavailable(r,'此阈值未收录，请改选可用阈值。');
 const chosen=rows.filter(x=>r.xs.includes(x.year));
 r.keys=['年份',title+'（'+unit+'）','有效日数','全年天数','可用日均温来源'];
 r.rows=chosen.map(x=>[x.year,x[field]!==x.n?null:cuts.length?x[mode][cuts.indexOf(cut)]:x[mode],x[field],x.n,x.v.join('/')]);
 if(mode!=='avg'&&mode!=='warm'){r.keys.pop();r.rows.forEach(row=>row.pop())}
 r.labels=[title];r.points=r.rows.map(x=>x.slice(0,2));
 const bad=r.rows.filter(x=>x[1]===null);
 if(bad.length)r.note.push((bad.length>5?bad.length+' 个年份':bad.map(x=>x[0]).join('、')+' 年')+'缺测，已排除。');
 r.refs=[['Menne et al. (2012)','https://www.ncei.noaa.gov/products/land-based-station/global-historical-climatology-network-daily'],['GHCN 字段与观测说明','https://www.ncei.noaa.gov/pub/data/ghcn/daily/readme.txt']];
 const done=summarizeTrend(r);
 if(done.empty)done.message='只统计逐日记录完整的年份。可查看原始日值，或调整时间范围。';
 if(/逐日|每一天|原始数据|每天|每日|日度|日数据/.test(a.query)){
  r.daily=true;
  r.note.unshift('下图是年度汇总。原始日值可按所选日期直接下载，空值保留。');
 }
 const code={avg:'TAVG',warm:'TAVG',hot:'TMAX',mm:'PRCP',wet:'PRCP'}[mode];
 const lo=Math.max(r.left,r.limits.start),hi=Math.min(r.right,r.limits.end);
 if(lo<=hi)r.dailyUrl=`https://www.ncei.noaa.gov/access/services/data/v1?dataset=daily-summaries&stations=CHM00059134&dataTypes=${code}&startDate=${lo}-01-01&endDate=${hi}-12-31&units=metric&format=csv`;
 return done;
}
function seaReport(a,o,data){
 const d=data.sea,years=d.rows.map(x=>x[0]);
 const r=baseReport(a,'厦门站 · 年均相对海平面','毫米',d.url,'PSMSL · 厦门站 727',['geo-psmsl','geo-uhslc'],years,o);
 r.foot='相对当地参考基准（RLR）的水位。原始档案的年均值止于 2003 年，月均值延续至 2004 年。';
 r.refs=[['验潮站资料 · Holgate et al. (2013)','https://psmsl.org/data/obtaining/stations/727.php']];
 if(!r.xs.length)return unavailable(r,'厦门站的这组年均记录不覆盖所选年份。');
 r.keys=['年份','年均海平面（RLR 毫米）','插补标记'];r.rows=d.rows.filter(x=>r.xs.includes(x[0]));
 r.points=r.rows.map(x=>x.slice(0,2));r.labels=['相对海平面'];const count=r.rows.filter(x=>x[2]==='Y').length;
 if(count)r.note.push(`有 ${count} 年带插补标记，已在表中注明。`);
 summarizeTrend(r);
 if(r.points.length>=5){
  const c=correlate(r.points);
  r.head=`${spanText(r.points[0][0],r.points.at(-1)[0])} 年，年均相对海平面沿拟合线每年${c.slope>=0?'上升':'下降'} ${fmt(Math.abs(c.slope))} 毫米。`;
  r.message=`按 ${c.n} 个年度的站点记录做线性拟合，不能用来推算今天的水位。`;
 }
 return r;
}
function archiveReport(a,o,data){
 const astro=a.kind==='planet',d=data[a.kind],years=d.rows.map(x=>x[0]),unit=astro?'颗':'件';
 const r=baseReport(a,astro?'系外行星 · 发现方法':'MoMA · 新入藏作品',unit,d.url,astro?'NASA Exoplanet Archive':'MoMA 开放馆藏',astro?['tech-nasa','tech-exoeu']:['archive-art','hum-moma'],years,o,{start:2016});
 r.refs=astro?[['Caltech / NASA · Christiansen et al. (2025)','https://exoplanetarchive.ipac.caltech.edu/docs/acknowledge.html']]:
  [['馆藏元数据 · CC0','https://creativecommons.org/publicdomain/zero/1.0/']];
 r.foot=astro?'按发现年份统计行星综合表中的记录，不计当年尚未结束的部分。':'按入藏日期统计馆藏记录，不含缺少入藏年份的作品。作品创作年份可能早于入藏年份。';
 if(!r.xs.length)return unavailable(r);
 r.keys=['年份',...d.labels,'合计'];
 r.rows=d.rows.filter(x=>r.xs.includes(x[0])).map(x=>[...x,sum(x.slice(1))]);
 const cats=d.labels.map((l,i)=>[l,sum(r.rows.map(x=>x[i+1]))]).sort((a,b)=>b[1]-a[1]);
 const total=sum(cats.map(c=>c[1]));
 if(!total)return unavailable(r);
 const big=cats.find(x=>x[0]!=='其他');
 const focus=o.group??d.labels.find(x=>x!=='其他'&&(a.query.includes(x)||x==='凌星法'&&/凌日/.test(a.query)));
 const yearly=focus||/每年|逐年|历年|哪年|哪一年|改变|变化|趋势|哪几年|越来越|多少颗|一共|增加|发现数量|数量最多的年份/.test(a.query);
 r.groups=[['type',astro?'按发现方法':'按藏品类别'],['total','按年份'],...d.labels.map(l=>[l,l])];
 r.group=focus||(yearly?'total':'type');
 if(r.group==='type'){
  const pct=fmt(big[1]/total*100,1);
  r.shape='bars';r.points=cats.filter(x=>x[1]);r.labels=[astro?'发现数量':'入藏数量'];
  r.head=astro?`${spanText(r.left,r.right)} 年，凌星法、视向速度法等方法共发现 ${fmt(total)} 颗系外行星。`:`${spanText(r.left,r.right)} 年，入藏最多的单一类别是${big[0]}，共 ${fmt(big[1])} 件。`;
  r.message=astro?`${big[0]}数量最多，共 ${fmt(big[1])} 颗，占 ${pct}%。`:`占同期 ${fmt(total)} 件新入藏记录的 ${pct}%。`;
 }else{
  const k=r.group==='total'?-1:d.labels.indexOf(r.group)+1;
  r.labels=[r.group==='total'?'全部':r.group];r.points=r.rows.map(x=>[x[0],x.at(k)]);
  const top=r.points.slice().sort((a,b)=>b[1]-a[1])[0],count=sum(r.points.map(x=>x[1]));
  r.head=`${spanText(r.xs[0],r.xs.at(-1))} 年，${r.group==='total'?'':r.group}共${astro?'发现':'入藏'} ${fmt(count)} ${unit}。`;
  r.message=r.points.length>1&&count?`其中 ${top[0]} 年最多，共 ${fmt(top[1])} ${unit}。`:'';
 }
 return r;
}
function worldReport(a,o,data){
 const w=data.world,ids=o.metrics??a.metrics,keyX=ids[0],keyY=ids[1];
 const x=w.series[keyX],y=w.series[keyY],place=o.loc??a.loc;
 const get=(m,id,year)=>m.data[id]?.[year-w.start]??null;
 const cross=/^(?:各国|哪些国家)|国家之间|国家中|全世界|排名|全球.*最高|全球.*最低|排行|哪个国家|各个国家|各国|国家中|哪个经济体|有多少国家|最多的国家|最少的国家|哪里最|越.*越|富国|国家越/.test(a.query);
 const rankDiff=y&&x.unit===y.unit&&/差距|相差|差别|男女.*差|差异|差值/.test(a.query)&&(!place.length||cross);
 let view=o.view??a.presetView??(rankDiff?'gap':!y?(!place.length&&cross||place.length===1&&place[0]==='WLD'&&cross?'rank':'time'):((place.length===1||place.length===2&&place.includes('WLD'))&&!cross?'dual':'scatter'));
 if(!y&&['dual','gap','scatter'].includes(view))view='time';
 if(y&&view==='gap'&&x.unit!==y.unit)view='scatter';
 const countries=(place.length?place:['CHN']).slice(0,5);
 const u=m=>'https://data.worldbank.org/indicator/'+m;
 const ys=seq(w.start,w.end),wide=['gap','rank','scatter'].includes(view);
 const possible=ys.filter(yr=>{
  const sample=(wide?Object.keys(w.names).filter(c=>c!=='WLD'):view==='dual'?countries.slice(0,1):countries);
  const pairs=sample.filter(id=>valid(get(x,id,yr))&&(!y||view==='time'||valid(get(y,id,yr))));
  return wide?pairs.length>=5:pairs.length>0;
 });
 const r=baseReport(a,x.label,x.unit,u(keyX),'世界银行 · WDI',['ext-world-bank-wdi'],possible.length?possible:ys,o,
 {start:Math.max(1990,possible[0]||1960),end:possible.at(-1)||2025});
 Object.assign(r,{view,keyX,keyY,where:countries,wide,hasPair:!!y,periods:possible});
 if(/为什么|原因|因果|造成|影响|导致/.test(a.query))r.note.unshift('这些数据能显示变化和相关性。解释原因还需要其他证据。');
 if(!place.length&&!wide)r.note.unshift('未指定地区，先显示中国。可在图上方切换。');
 if(place.length>5&&!wide)r.note.push('图中显示前五个经济体。');
 if(ids.length>2)r.note.push('先比较所选的两项指标。');
 r.refs=[[x.label,u(keyX)]];
 if(y&&view!=='time')r.refs.push([y.label,u(keyY)]);
 r.refs.push(['WDI 数据说明','https://datacatalog.worldbank.org/search/dataset/0037712/world-development-indicators'],
  ['CC BY 4.0 · 节选、翻译与计算','https://creativecommons.org/licenses/by/4.0/']);
 r.foot=x.label+'，'+x.note+(y&&view!=='time'?' '+y.label+'，'+y.note:'');
 if(!possible.length)return unavailable(r,'这组指标在所选地区没有共同观测。');
 if(wide){
  const pairsFor=yr=>Object.keys(w.names).filter(id=>id!=='WLD'&&valid(get(x,id,yr))&&(!y||view==='rank'||valid(get(y,id,yr))));
  const times=possible.filter(yr=>(a.range[0]===null||a.range[0]<=yr)&&(a.range[1]===null||a.range[1]>=yr));
  let yr=o.year??(a.range[0]===a.range[1]&&a.range[0]?a.range[0]:times.slice().reverse().find(t=>pairsFor(t).length>=60)??times.at(-1));
  r.year=yr??a.range[1]??a.range[0];r.left=r.right=r.year;
  if(!yr||!possible.includes(yr))return unavailable(r,'所选年份没有足够的共同观测。');
  const scope=pairsFor(yr);
  r.rows=scope.map(id=>[w.names[id],get(x,id,yr),...(y&&view!=='rank'?[get(y,id,yr)]:[])]);
  r.keys=['经济体',x.label+'（'+x.unit+'）',...(y&&view!=='rank'?[y.label+'（'+y.unit+'）']:[])];
  if(view==='scatter'){
   r.shape='scatter';r.points=r.rows;r.xUnit=x.unit;r.yUnit=y.unit;
   r.name=`${yr} 年 · ${x.label}与${y.label}`;r.labels=[x.label,y.label];
   r.head=assocText(r.rows.map(z=>z.slice(1)),`${yr} 年，`);
   r.message='每个点代表一个经济体。相关程度受极端值影响，不能据此判断因果。';
  }else{
   const gap=view==='gap',inc=/最少|最低|最小|从低到高|最短/.test(a.query);
   const idx=gap?3:1;
   r.unit=gap?deltaUnit(x.unit):x.unit;
   if(gap){r.keys.push('绝对差距（'+r.unit.trim()+'）');for(const row of r.rows)row.push(Math.abs(row[1]-row[2]))}
   r.rows.sort((a,b)=>(inc?1:-1)*(a[idx]-b[idx]));
   r.shape='bars';r.points=r.rows.slice(0,10).map(row=>[row[0],row[idx]]);
   r.labels=[gap?'绝对差距':x.label];r.name=`${yr} 年 · ${x.label}${gap?'与'+y.label+'的差距':''}`;
   r.head=`${yr} 年有记录的 ${r.rows.length} 个经济体中，${r.points[0][0]}${gap?'的差距':'的'+x.label}${inc?'最小':'最大'}，为 ${amount(r.points[0][1],r.unit)}。`;
   r.message='图中显示前十位，完整名次可在数据表中查看。';
  }
  r.rows=r.rows.map(row=>[yr,...row]);r.keys=['年份',...r.keys];
  return r;
 }
 if(a.range[1]!==null&&a.range[1]<1990&&a.range[0]===null&&o.start===undefined){r.left=possible[0];r.xs=possible.filter(yr=>yr<=r.right)}
 if(!r.xs.length)return unavailable(r);
 // Include absent years as nulls. Missing values must break the line.
 const years=seq(Math.max(w.start,r.left),Math.min(w.end,r.right));
 if(view==='dual'){
  const id=countries[0];
  r.keys=['年份',x.label+'（'+x.unit+'）',y.label+'（'+y.unit+'）'];r.labels=[x.label,y.label];
  r.name=w.names[id]+' · '+x.label+'与'+y.label;
  r.rows=years.map(t=>[t,get(x,id,t),get(y,id,t)]);
  const paired=r.rows.filter(row=>valid(row[1])&&valid(row[2]));
  if(!paired.length)return unavailable(r);
  const f=paired[0],l=paired.at(-1);
  if(paired.length===1){
   r.head=`${w.names[id]} ${f[0]} 年，${x.label}为 ${amount(f[1],x.unit)}，${y.label}为 ${amount(f[2],y.unit)}。`;r.message='所选区间仅有一个共同观测年份。';
  }else if(x.unit===y.unit&&/差距|差别|差异|相差|赶上/.test(a.query)){
   const first=Math.abs(f[1]-f[2]),last=Math.abs(l[1]-l[2]);
   r.head=gapSentence(f[0],l[0],first,last,x.unit);
   r.message=`${l[0]} 年，${x.label}为 ${amount(l[1],x.unit)}，${y.label}为 ${amount(l[2],y.unit)}。`;
  }else{
   r.head=`${f[0]}–${l[0]} 年，${x.label}${delta(f[1],l[1],x.unit)}，${y.label}${delta(f[2],l[2],y.unit)}。`;
   r.message=assocText(paired.map(z=>z.slice(1)))+' 共同的时间趋势可能影响相关系数。';
  }
  if(x.unit===y.unit){r.points=r.rows}
  else{
   r.points=paired;r.shape='scatter';r.xUnit=x.unit;r.yUnit=y.unit;
   r.message+=' 每个点代表一年。';
  }
  if(paired.length<years.length)r.note.push(`有 ${years.length-paired.length} 年缺少配对数据。`);
  return r;
 }
 r.labels=countries.map(id=>w.names[id]);r.keys=['年份',...r.labels.map(label=>label+' · '+x.label+'（'+x.unit+'）')];
 r.rows=years.map(t=>[t,...countries.map(id=>get(x,id,t))]);r.points=r.rows;
 const paired=r.rows.filter(row=>row.slice(1).every(valid)),f=paired[0],l=paired.at(-1);
 const firstCountry=r.labels[0],secondCountry=r.labels[1];
 if(!paired.length){
  if(!r.rows.some(row=>row.slice(1).some(valid)))return unavailable(r);
  r.head='没有可直接比较的共同年份。';r.message='图中保留各自有记录的年份。';return r;
 }
 if(paired.length<r.rows.length)r.note.push(`${r.rows.length-paired.length} 年记录不全，比较时仅使用共同年份。`);
 if(countries.length===1){
  r.name=firstCountry+' · '+x.label;
  r.head=paired.length===1?`${l[0]} 年，${firstCountry}的${x.label}为 ${amount(l[1],x.unit)}。`:
    `${f[0]}–${l[0]} 年，${firstCountry}的${x.label}从 ${amount(f[1],x.unit)} 变为 ${amount(l[1],x.unit)}。`;
  r.message=paired.length>1?`前后${delta(f[1],l[1],x.unit)}，共 ${paired.length} 个有效年份。`:'';
 }else if(countries.length===2){
  const va=Math.abs(f[1]-f[2]),vb=Math.abs(l[1]-l[2]);
  r.head=paired.length>1?gapSentence(f[0],l[0],va,vb,x.unit):`${f[0]} 年，两地相差 ${amount(vb,deltaUnit(x.unit))}。`;
  r.message=`${l[0]} 年，${firstCountry}为 ${amount(l[1],x.unit)}，${secondCountry}为 ${amount(l[2],x.unit)}。`;
 }else{
  const ranking=l.slice(1).map((n,i)=>[n,r.labels[i]]).sort((a,b)=>b[0]-a[0]);
  r.head=`${l[0]} 年，${ranking[0][1]}的${x.label}最高，为 ${amount(ranking[0][0],x.unit)}。`;
  r.message=`所选 ${countries.length} 个经济体有 ${paired.length} 个共同年份。`;
 }
 return r;
}
function gapSentence(y1,y2,a,b,u){
 const word=Math.abs(b-a)<.00001?'保持在':a>b?'缩小到':'扩大到';
 return `${y1}–${y2} 年，差距${word==='保持在'?'':'从 '+amount(a,deltaUnit(u))+' '}${word} ${amount(b,deltaUnit(u))}。`;
}
function dataFor(kind){return ['weather','sea','world','planet','museum'].includes(kind)?loadSeries():null}
function compute(a,opts,data){
 if(a.kind==='xiamen')return bookReport(a,opts);
 if(a.kind==='student')return studyReport(a,opts);
 if(a.kind==='world')return worldReport(a,opts,data);
 if(a.kind==='weather')return climateReport(a,opts,data);
 if(a.kind==='sea')return seaReport(a,opts,data);
 if(a.kind==='planet'||a.kind==='museum')return archiveReport(a,opts,data);
 if(a.kind==='table')return localReport(a,opts);
 return null;
}
