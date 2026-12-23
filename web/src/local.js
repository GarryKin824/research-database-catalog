// Regional tables and grouped education statistics use the same dictionary as the skill.
function regionalIntent(q,[start,end]){
 const rules=DB.terms,match=p=>new RegExp(p).test(q);
 const xm=match(rules.xm);
 if(!xm&&!match(rules.denyStudent)&&!match(rules.other)){
  const features=Object.keys(rules.study).filter(k=>match(rules.study[k]));
  if(features.length===1&&/成绩|分数|学业|期末|考得|考分|g3|student performance/.test(q)&&
      /学生|中学|高中|葡萄牙|课程|数学|student performance|uci/.test(q)&&!(start||end)){
   return {kind:'student',feature:features[0],course:/葡萄牙语|葡语/.test(q)?'por':'mat'};
  }
 }
 if(!xm||match(rules.other)||match(rules.unsupported))return;
 const district=match(rules.unit);
 const monthly=match(rules.temporal);
 if(!district&&!/农村|人均工资收入|户籍|老龄|出生|死亡|流动人口|人均消费|人口密度|同比增速|每平方|实际gdp|实际生产|增长率|占比变化|岛外|投资|手机|生活成本|疫情|为什么|原因/.test(q)){
  for(const [first,second,x,y] of rules.combo){
   if(!match(x)||!match(y))continue;
   const months=DB.local.city[first].dimension==='月份';
   if(months&&!(monthly||start===2025&&end===2025)||monthly&&!months)return;
   return {kind:'xiamen',cityKey:first,compare:second};
  }
 }
 if(match(rules.cause))return;
 if((monthly||start===2025&&end===2025)&&!district&&!/高温日|大雨|暴雨|小时|预报|极端|达标|阈值|岛外|哪天|夏季|夏天|冬天|夏日|[0-9]+度|超过|低于|最高气温记录|日最高|单日|最冷的一天|最热的一天/.test(q)){
  const wet=/雨量|降雨|降水|下雨|雨天|雨日|最多雨|雨最多|雨最少|雨下得|下了多少雨|下的雨/.test(q),warm=/气温|最冷|最热|最暖|最凉|温度/.test(q);
  if(wet!==warm)return {kind:'xiamen',cityKey:warm?'temp':/天数|日数|雨天|雨日|几天|多少天/.test(q)?'rain_days':'rain'};
 }
 const keys=[];
 for(let [key,pattern,deny] of rules.city){
  if(!match(pattern)||match(deny))continue;
  if(['college','xmu'].includes(key)&&!match(rules.studentCount))continue;
  if(key==='college'&&keys.includes('xmu'))continue;
  if(!['pop','gdp','urban'].includes(key)&&district)continue;
  if(monthly&&key!=='house')continue;
  if(['pop','gdp'].includes(key)&&/岛内|岛外/.test(q))key=key==='pop'?'island_pop':'island_output';
  else if(key==='gdp'&&district)key='output';
  keys.push(key);
 }
 if(keys.length===1)return {kind:'xiamen',cityKey:keys[0]};
}
function cityReferences(q){
 if(!new RegExp(DB.terms.xm).test(q))return [];
 const ignore=new Set('情况 厦门 门市 全市 基本 历年 分区 各区 经济 企业 主要 统计 居民 以上 年度 年末 实际 普通 学校 数量 生产 人口 指数 社会 消费 全体 收入 地区'.split(' '));
 const scores=[];
 for(const [tid,title] of Object.entries(DB.local.catalog)){
  const label=title.split(/[（(]/)[0].replace(/^历年/,'').replace(/情况$/,'');
  let score=q.includes(label)?12:0;
  if(DB.terms.tableTerms[tid]&&new RegExp(DB.terms.tableTerms[tid]).test(q))score+=7;
  for(let i=0;i+1<label.length;i++){
   const part=label.slice(i,i+2);
   if(!ignore.has(part)&&q.includes(part))score++;
  }
  if(score>=2)scores.push({score,title,tid,url:DB.local.base+tid+'.html'});
 }
 return scores.sort((a,b)=>b.score-a.score).slice(0,4);
}
function studyReport(a,o){
 const course=o.course??a.course,feature=o.feature??a.feature;
 const c=DB.local.student[course],f=c.features[feature],url='https://doi.org/10.24432/C5TG7T';
 const r=baseReport(a,'葡萄牙两所中学 · '+c.name+'成绩','分',url,'UCI · Student Performance',['student-study'],[2008],{});
 const lo=f.rows[0],hi=f.rows.at(-1),n=c.n;
 r.course=course;r.feature=feature;r.shape='bars';r.left='';r.right='';r.hideTime=true;r.periodLabel='葡萄牙两所中学';
 r.rows=f.rows;r.keys=[f.label,'末次成绩均值（满分 20）','人数'];r.labels=['末次成绩'];r.points=f.rows.map(v=>v.slice(0,2));
 const up=hi[1]>lo[1];
 const text=feature==='studytime'?'每周学习':feature==='traveltime'?'上学用时':feature==='internet'?'家中':feature==='goout'?'外出频率':'缺席';
 const name=v=>text+(feature==='absences'&&v[0]==='从未缺席'?' 0 次':v[0]);
 r.head=`${name(hi)}的学生平均 ${fmt(hi[1])} 分，${name(lo)}的学生平均 ${fmt(lo[1])} 分。`;
 const monotonic=f.rows.slice(1).every((v,i)=>up?v[1]>=f.rows[i][1]:v[1]<=f.rows[i][1]);
 const highGroup=[...f.rows].sort((a,b)=>b[1]-a[1])[0];
 r.message=`${c.name}课 ${n} 人，满分 20 分。`+(monotonic||feature==='internet'?'':`${name(highGroup)}的学生均分最高（${fmt(highGroup[1])} 分）。`)+'分组差异不能说明因果。';
 r.foot='按末次成绩 G3 统计，含零分。两门课有重复学生，分开计算。'+(feature==='goout'?'外出频率由 1 级（很少）到 5 级（频繁）。':'');
 r.refs=[['Cortez, 2008 · CC BY 4.0','https://creativecommons.org/licenses/by/4.0/']];
 return r;
}
function cityColumns(k,t,a,o){
 const q=a.query;
 const map={xmu:['在校|学生总数','招|新生','毕业','女性|女生|性别','教师|老师'],gdp:['全市','第一产业|一产','第二产业|二产','第三产业|三产|服务业'],spend:['收入','消费支出','食品'],house:['新房|新建','二手|存量'],temp:['月均|平均气温','平均最高','平均最低'],rain:['月降','单日最大']};
 const m=map[k==='college'?'xmu':k];
 const zones=['pop','output','urban'].includes(k);
 const all=t.columns.map((n,i)=>i);
 let ids=all.filter(i=>m?m[i]&&new RegExp(m[i]).test(q):q.includes(t.columns[i]));
 if(k.startsWith('island_')&&/岛内外/.test(q))ids=all;
 if(k==='house'){
  const shift=/环比/.test(q)?2:0;
  ids=(ids.length?ids:[0,1]).map(i=>i+shift);
 }
 if(ids.length>1&&zones)ids.sort((a,b)=>q.indexOf(t.columns[a])-q.indexOf(t.columns[b]));
 if(!ids.length&&zones&&new RegExp(DB.terms.unit).test(q))ids=all.filter(i=>t.columns[i]!=='全市');
 if(!ids.length)ids=k.startsWith('island_')||k==='output'?all:[0];
 const groups=[['auto',ids.length===1?t.columns[ids[0]]:ids.length===2?ids.map(i=>t.columns[i]).join('与'): '所选项目']];
 if(zones)groups.push(['zones','六区对比']);
 if(k.startsWith('island_')||k==='house'||k==='spend')groups.push(['all','全部对比']);
 const v=o.cityView??'auto';
 if(v==='zones')ids=all.filter(i=>t.columns[i]!=='全市');
 else if(v==='all')ids=all;
 else if(v!=='auto'&&all.includes(+v))ids=[+v];
 return {ids,v,groups:[...groups,...all.map(i=>[String(i),t.columns[i]])].filter((pair,index,array)=>pair[0]===v||!array.slice(0,index).some(other=>pair[1]===other[1]))};
}
function bookReport(a,o){
 const key=o.cityKey??a.cityKey,t=DB.local.city[key],q=a.query;
 const paired=o.compare===undefined?a.compare:o.compare;
 if(paired&&paired!==key)return pairedCity(a,o,key,paired);
 const monthly=t.dimension==='月份',tour=key==='visits';
 const years=monthly?[2025]:t.rows.map(v=>v[0]);
 const url=tour?'https://tjj.xm.gov.cn/tjzl/ndgb/':DB.local.base+t.tid+'.html';
 const name=(key==='xmu'||key==='college'?'':'厦门 · ')+t.name;
 const r=baseReport(a,name,t.unit,url,tour?'厦门市统计局 · 年度公报':'厦门年鉴 · 表 '+t.tid,[tour?'xm-tour':'xm-book'],years,o);
 const {ids,v,groups}=cityColumns(key,t,a,o);
 Object.assign(r,{cityKey:key,cityView:v,cityGroups:t.columns.length>1?groups:[],foot:t.note});
 if(!r.xs.length)return unavailable(r,'这张表没有所选年份的数据。');
 if(monthly){
  r.name='2025 年 · '+r.name;r.hideTime=true;r.monthly=true;r.periodLabel='2025 年';
 }
 const rows=t.rows.filter(row=>monthly||r.xs.includes(row[0]));
 r.keys=[...(monthly?['年份']:[]),t.dimension,...t.columns.map(n=>n+(t.unit?'（'+t.unit+'）':''))];
 r.rows=monthly?rows.map(row=>[2025,...row]):rows;
 r.labels=ids.map(i=>t.columns[i]);r.points=rows.map(row=>[row[0],...ids.map(i=>row[i+1])]);
 const f=r.points[0],l=r.points.at(-1),first=f[0],last=l[0],span=spanText(first,last);
 const show=n=>fmt(n)+t.unit;
 if(monthly){
  const low=/最低|最冷|最少|最小|最干|最凉/.test(q);
  const top=r.points.slice().sort((a,b)=>(low?1:-1)*(a[1]-b[1]))[0];
  const chosen=q.match(/(?:^|[^\d])(1[0-2]|[1-9])\s*月(?!份.*最)/);
  const hits=chosen?r.points[+chosen[1]-1]:null;
  if(key==='house'||hits){
   const m=hits||l;
   r.head=`2025 年 ${m[0]} 月，${r.labels.map((s,i)=>s+'为 '+show(m[i+1])).join('，')}。`;
   r.message=key==='house'?'低于 100 代表低于对应比较期。':'';
  }else{
   r.head=`${top[0]} 月的${r.labels[0]}最${low?'低':'高'}，为 ${show(top[1])}。`;
   r.message=t.annual!=null&&ids[0]===0?`全年${key==='temp'?'平均气温':key==='rain'?'降雨量':'降雨日数'}为 ${show(t.annual)}。`:'';
  }
  return r;
 }
 if(tour){
  r.head=`${last} 年，厦门接待国内外游客 ${show(l[1])}。`;
  r.message=first!==last?`所选年份中，${rows.slice().sort((a,b)=>b[1]-a[1])[0][0]} 年公布的游客量最多。`:'';
  if(/疫情前|恢复到|回到/.test(q)&&first===2019){
   const year=rows.find(row=>row[0]>2020&&row[1]>=f[1]);
   r.head=year?`按各年公报原值，${year[0]} 年首次回到 2019 年的游客量以上。`:'所选年份内，2020 年后的公报原值均未超过 2019 年。';
   r.message=`2019 年接待 ${show(f[1])}${year?'，'+year[0]+' 年为 '+show(year[1]):''}。`;
  }
  r.refs=rows.map(v=>[v[0]+' 年',t.links[v[0]]]);
  r.shape='bars';
  r.points=r.points.map(p=>[String(p[0]),p[1]]);
  return r;
 }
 if((key==='xmu'||key==='college')&&/师生比|女生占|女生比|女性比例|女生比例|男女比/.test(q)){
  const staff=/师生比/.test(q);
  r.labels=[staff?'每位专任教师对应的学生数':'在校女生占比'];r.unit=staff?'人':'%';
  r.points=rows.map(v=>[v[0],staff?v[1]/v[5]:v[4]/v[1]*100]);
  r.rows=r.rows.map((v,i)=>[...v,r.points[i][1]]);r.keys.push(r.labels[0]+'（'+r.unit+'）');
  r.head=`${last} 年，${t.name}${r.labels[0]}为 ${fmt(r.points.at(-1)[1])}${r.unit}。`;
  r.message='用年鉴中的在校生、女生或专任教师人数计算。';return r;
 }
 if(ids.length===1){
  const label=r.labels[0],subject=label==='全市'?'全市'+t.name:label+(key==='pop'?'常住人口':key==='urban'?'城镇化率':key==='output'?'生产总值':'');
  r.head=first===last?`${last} 年，${subject}为 ${show(l[1])}。`:`${first}–${last} 年，${subject}从 ${show(f[1])} 变为 ${show(l[1])}。`;
  r.message=first===last?'':`前后${delta(f[1],l[1],t.unit)}。`;
  if(/有多少|多少人|有几|共有|一共|现在/.test(q)&&!/(增长|变化|差异|对比|相差)/.test(q)&&first!==last){
   r.head=`${last} 年，${subject}为 ${show(l[1])}。`;
   r.message=`比 ${first} 年${delta(f[1],l[1],t.unit)}。`;
  }
  return r;
 }
 const low=/最少|最低|最小|最慢|更慢|更低|更少/.test(q),growth=first!==last&&/增长|增量|变多|增加|涨了|涨得|变得|增幅|变化更大/.test(q);
 const relative=growth&&/更快|最快|最慢|增幅|增速|增得|增长率/.test(q)&&t.unit!=='%';
 const ranking=r.labels.map((n,i)=>[n,growth?relative?(l[i+1]/f[i+1]-1)*100:l[i+1]-f[i+1]:l[i+1]]);
 ranking.sort((a,b)=>(low?1:-1)*(a[1]-b[1]));
 const suffix=relative?'%':growth?deltaUnit(t.unit):t.unit;
 const best=ranking[0],winners=ranking.filter(x=>Math.abs(x[1]-best[1])<1e-7).map(v=>v[0]);
 const metric=key.startsWith('island_')?t.name.split(' ·')[0]:key==='output'?'生产总值':t.name;
 const cross=r.points.find((p,i,list)=>i>0&&list[i-1][1]>=list[i-1][2]&&p[1]<p[2]);
 if(ids.length===2&&first!==last&&['pop','urban','output'].includes(key)&&/超过|高于|赶超|多于|反超/.test(q)){
  const later=r.points.find((p,i,list)=>i>0&&list[i-1][1]<=list[i-1][2]&&p[1]>p[2]);
  const [n,m]=r.labels;
  r.head=`${last} 年，${n}${metric}${l[1]===l[2]?'与'+m+'持平':(l[1]>l[2]?'高于':'低于')+m+' '+fmt(Math.abs(l[1]-l[2]))+deltaUnit(t.unit)}。`;
  if(later)r.head+=`${later[0]} 年首次在所选区间内超过。`;
 }else if(ids.length===2&&first!==last&&key.startsWith('island_')&&/首次|何时|什么时候|哪年|哪一年|超过|反超/.test(q)){
  r.head=cross?`${cross[0]} 年，岛外${metric}首次在所选区间内超过岛内。`:`${span} 年没有观察到岛外从不高于岛内转为超过岛内。`;
 }else if(ids.length===2&&key.startsWith('island_')&&first!==last&&!relative&&/变化|变了|不同/.test(q)){
  r.head=`${span} 年，${r.labels.map((n,i)=>n+metric+delta(f[i+1],l[i+1],t.unit)).join('，')}。`;
 }else if(relative&&ids.length===2){
  const [a,b]=ranking;
  const rate=v=>Math.abs(v)<.005?'基本持平':(v<0?'下降 ':'增长 ')+fmt(Math.abs(v))+'%';
  r.head=`${span} 年，${a[0]}${metric}${rate(a[1])}，${b[0]}${rate(b[1])}。`;
 }else if(growth){
  r.head=`${span} 年，${winners.join('、')}的${metric}${relative?'增幅':'增量'}最${low?'小':'大'}，为 ${fmt(best[1])}${suffix}。`;
 }else{
  r.head=`${last} 年，${winners.join('、')}的${metric}最${low?'低':'高'}，为 ${show(best[1])}。`;
 }
 r.message=ids.length===2&&first!==last?`${span} 年，${r.labels.map((n,i)=>n+delta(f[i+1],l[i+1],t.unit)).join('，')}。`:
  ranking.slice(0,3).map(([k,v])=>k+' '+fmt(v)+suffix).join('，')+'。';
 if(ids.length===2&&key.startsWith('island_')&&first!==last&&!relative&&/变化|变了|不同/.test(q))r.message=`${last} 年，${r.labels.map((n,i)=>n+' '+show(l[i+1])).join('，')}。`;
 if(ids.length===2&&key.startsWith('island_')&&cross&&!r.head.includes('首次'))r.message+=` ${cross[0]} 年，岛外首次在这段时间内超过岛内。`;
 if(first===last){r.shape='bars';r.points=ranking}
 return r;
}


function pairedCity(a,o,first,second){
 const sets=DB.local.city,t=sets[first],b=sets[second],monthly=t.dimension==='月份';
 const label=d=>d.name+(d.columns.length>1&&d.columns[0]!=='全市'?' · '+d.columns[0]:'');
 const index=new Map(b.rows.map(row=>[row[0],row[1]]));
 const pairs=t.rows.filter(row=>index.has(row[0])).map(v=>[v[0],v[1],index.get(v[0])]);
 const years=monthly?[2025]:pairs.map(p=>p[0]);
 const url=d=>d.tid?DB.local.base+d.tid+'.html':'https://tjj.xm.gov.cn/tjzl/ndgb/';
 const r=baseReport(a,'厦门 · '+label(t)+'与'+label(b),'',url(t),'厦门市统计局 · '+label(t),[...new Set([first,second].map(k=>k==='visits'?'xm-tour':'xm-book'))],years,o);
 Object.assign(r,{cityKey:first,compare:second,cityView:'auto',cityGroups:[],foot:t.note+(t.note===b.note?'':b.note),shape:'scatter',labels:[label(t),label(b)],xUnit:t.unit||'指数',yUnit:b.unit||'指数'});
 r.refs=[[label(b),url(b)]];
 if(!r.xs.length)return unavailable(r,'这两个指标在所选范围内没有共同记录。');
 r.keys=[...(monthly?['年份']:[]),t.dimension,...[t,b].map(d=>label(d)+(d.unit?'（'+d.unit+'）':''))];
 r.points=pairs.filter(v=>monthly||r.xs.includes(v[0]));
 r.rows=monthly?r.points.map(v=>[2025,...v]):r.points;
 if(monthly){
  r.hideTime=true;r.monthly=true;r.periodLabel='2025 年';r.name='2025 年 · '+r.name;
 }
 if(r.points.length===1){
  const [y,x,z]=r.points[0];
  r.head=`${y} 年，${label(t)}为 ${fmt(x)}${t.unit}，${label(b)}为 ${fmt(z)}${b.unit}。`;
  r.message='仅有一个共同年份，无法估计相关系数。';
 }else{
  r.head=assocText(r.points.map(v=>v.slice(1)),monthly?'2025 年，':spanText(r.xs[0],r.xs.at(-1))+' 年，');
  r.message='每个点代表一个'+(monthly?'月。两项指标都随季节变化，':'年份。两项指标都可能随时间变化，')+'相关性不能用来判断因果。';
 }
 return r;
}
