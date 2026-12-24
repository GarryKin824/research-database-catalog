function paperOnly(q){
 return /doi\b|文献综述|研究现状|研究进展|参考文献|论文推荐|相关论文|期刊推荐|检索词|搜论文|论文怎么找|论文原文|找论文|文献有哪些/i.test(q);
}
function describe(q,subjects){
 const include=id=>subjects.some(t=>t.id===id), uni=/大学生|高校学生|本科生|研究生|大学校园|在校大学|高校在校/.test(q);
 const student=uni||/中学生|学生|孩子|小学生|青少年|同学/.test(q);
 const survey=subjects.some(t=>t.id.startsWith('social-')||/rd-(work|education|income|trust|online|wellbeing|care|wealth|pisa-score)|ai-use|learn-eval/.test(t.id));
 let title='',next='',cols=[],disqualify=[],questions=[];
 if(include('geo-green')&&include('geo-lst')){
  title='选定同一片区域，下载同期的植被指数和地表温度。';
  next='先做质量筛选，再将两份影像汇总到相同网格和时间段，比较不同植被覆盖水平下的地表温度。';
  cols=['网格编号','观测时段','植被指数','地表温度','质量标记'];
 }else if(include('social-transit')&&include('social-home')){
  title='比较新站周边和相似街区开通前后的房价。';
  next='找到站点开通日期和同一住宅的历史成交记录，按步行距离划分范围。全市房价指数不能单独回答站点周边有没有上涨。';
  cols=['匿名住宅编号','成交月份','成交单价','距车站步行米数','开通日期','面积','房龄'];
 }else if(include('social-transit')&&(include('geo-aqi')||include('geo-pm')||include('geo-co2'))){
  title='把通车日期与沿线、非沿线城市的同期观测对齐。';
  next='按月比较开通前后的变化，并检查两组城市在开通前的趋势。同步出台的环保政策和气象差异也会改变观测。';
  cols=['城市代码','月份','开通日期','距最近车站距离','环境指标','气温','降水量'];
 }else if(include('geo-night')&&(include('rd-citygdp')||include('rd-macro')||/经济|gdp/.test(q))){
  title='按同一套城市边界汇总夜间灯光，再与各市的经济数据配对。';
  next='用同一传感器和同一年份的影像，去掉云、火点和异常亮点。比较增长时用可比价增速，保留城市区划调整标记。';
  cols=['城市代码','年份','灯光辐亮度均值','有效像元数','可比价增长率','边界版本'];
 }else if((include('geo-temp')||include('geo-rain'))&&include('geo-co2')){
  title='一座城市的排放量与当地气温不能直接解释为因果。';
  next='先把行政区内的站点观测汇总到城市和年份，再与同范围的排放清单对齐。长期气候趋势和城市扩张都可能影响结果。';
  cols=['城市代码','年份','排放量','日最高气温达标天数','有效站点数','有效观测天数'];
 }else if(include('social-home')&&include('rd-people')){
  title='需要同一地区、同一时期的房价和人口序列。';
  next='厦门年鉴中的分区人口是年度值，住宅价格指数是全市月度值。只取 2025 年无法判断两项变化是否同步。先补齐历年同口径的价格指数。';
  if(!new RegExp(DB.terms.xm).test(q))next='先统一行政边界与时间频率。成交均价会受到户型组合影响，房价指数更适合比较变化。';
  cols=['区域代码','年份','常住人口','住宅销售价格指数','指数基期'];
 }else if(include('social-games')&&include('rd-pisa-score')){
  title='比较同一门课中，游戏时间不同的学生成绩如何变化。';
  next='记录考试前一周的日均游戏时长，把同一学生的上次成绩与本次成绩配对。只有总上网时间的问卷回答不了这个问题。';
  cols=['匿名编号','课程','日均游戏分钟数','上次成绩','本次成绩','平均睡眠小时数'];
  questions=['过去七天平均每天玩多长时间的电子游戏？','同一门课上一次和本次考试分别得了多少分？','过去七天平均每天睡了几个小时？'];
  if(uni)disqualify=['rd-pisa','student-study'];
 }else if(include('campus-fauna')){
  title='先用固定路线，记录每次观察到的个体数。';
  next='在同样的时段重复走访，按外观特征去除同次重复记录。用每小时观察数比较各区域。对外分享时合并位置，不公布精确点位。';
  cols=['匿名区域','观察日期','时段','观察分钟数','可区分个体数','天气'];
 }else if(include('social-pets')&&include('social-mood')){
  title='可以比较同一个人在不同日期的互动时长和心情评分。';
  next='固定每天的记录时点，分别记下互动前和互动后的心情，同时保留当天没有互动的记录。';
  cols=['匿名编号','日期','互动分钟数','互动前心情评分','互动后心情评分','当天压力评分'];
 }else if(include('social-sleep')&&include('rd-pisa-score')){
  title='可以比较同年级学生的入睡时间和成绩。';
  next=uni?'PISA 主要调查 15 岁左右的学生，不能给出大学生的答案。可以在同一门课内，将考试前一周的平均就寝时间与当次成绩配对。':'用同一批学生的作息记录和同一次考试成绩，避免把不同年级、试卷的分数直接放在一起。';
  cols=['匿名编号','年级','考试前一周平均入睡时间','平均睡眠小时数','上次成绩','本次成绩'];
  questions=['过去七天通常几点入睡？跨过午夜按次日记录。','过去七天每晚平均睡了几个小时？','同一门课的上次和本次成绩分别是多少？'];
  if(uni)disqualify=['rd-pisa','14620015'];
 }else if(include('rd-online')&&include('social-mood')){
  title='先区分使用时长与使用方式。';
  next='把同一人同期的使用时长、主动交流占比和情绪自评配在一起。较少线下交流的人也可能更常上网，相关性无法确定先后。';
  cols=['匿名编号','观测周','日均使用分钟数','主动交流分钟数','线下交流次数','自评得分'];
 }else if(include('ai-use')&&student){
  title='可以在同一学习任务中比较两组表现。';
  next='在课程允许、参与者同意的条件下，随机分配是否可用 AI，统一时间与材料，隐去组别后评分。再做一次独立完成的任务，可以区分即时表现和学习效果。';
  cols=['匿名编号','组别','前测得分','任务得分','独立后测得分'];
 }else if(include('hum-views-old')){
  title='先找同一处地标、不同时期的照片。';
  next='从档案图片中的建筑轮廓、街道走向和门牌定位同一视角。拍摄日期不详的照片可保留为时间区间，暂不判定先后。';
  cols=['馆藏编号','拍摄地点','最早年份','最晚年份','观察到的变化','原件链接'];
 }else if(include('geo-green')&&include('geo-lst')){
  title='可以比较相邻街区的绿量和地表温度。';
  next='选相同日期、云量低的影像，按同一边界计算植被指数和地表温度。地表温度与行人感受到的气温含义不同。';
  cols=['区域编号','影像日期','植被指数','地表温度','建筑密度','有效像元数'];
 }else if(include('tech-access')&&include('tech-cited')){
  title='可以比较同年、同领域论文的被引次数。';
  next='按 DOI 对齐开放状态和引用量，统一观察截止日。优先比较中位数，避免少数高被引论文主导均值。';
  cols=['DOI','发表年','领域','开放状态','被引次数','统计日期'];
 }else if(include('rd-income')&&include('rd-wellbeing')){
  title='先用同一轮问卷，把家庭收入与个人幸福感配对。';
  next='优先查 CFPS 同一年份的家庭和个人问卷。按家庭人数折算收入，再比较不同收入组的幸福感分布。';
  cols=['匿名个人编号','调查年份','家庭人均收入','自评幸福感','年龄','城乡类别'];
 }else if(include('hum-xmu')){
  title='先用校报和校史材料排出一条时间线。';
  next='从最早出现的称谓、后续更名和重要事件入手，回到对应日期的原始版面。';
  cols=['日期','刊名','版次','事件','涉及地点','原件出处'];
 }else if(include('hum-corpus')){
  title='可以用同类型的语料比较用法。';
  next='在同一类语料中按年代检索，按每百万字出现次数比较，并抽查上下文排除同形异义。';
  cols=['时期','体裁','检索词','有效出现次数','总字数','语料来源'];
 }else if(include('geo-level')&&include('geo-typhoon')){
  title='要用台风经过前后的逐时水位。';
  next='按距离和时间选取经过站点附近的风暴，把路径时刻和逐时潮位统一到同一时区。年均海平面不能反映短时风暴增水。';
  cols=['站号','观测时间','风暴编号','距中心距离','实测水位','天文潮位'];
 }else if(include('geo-temp')&&include('geo-rain')){
  title='可以比较同一站点不同气温下的降水。';
  next='匹配同一天的气温和降水，分月比较，避免季节差异主导结果。';
  cols=['日期','站号','日均气温','日降水量'];
 }else if(include('geo-occ')){
  title='可以先按同一区域和月份统计物种数。';
  next='将观测地点和日期对齐，按物种接受名去重，同时记录采样次数，区分发现记录增加与真实物种变多。';
  cols=['观察地点','日期','物种学名','记录编号','调查次数'];
 }else if(paperOnly(q)){
  title='可以先找相关论文，再从文献追到原始资料。';
  next='优先查看论文的数据来源和附录。找到正文后，粘贴其中一段可继续定位数据库。';
  cols=['论文题名','DOI','发表年份','研究对象','数据来源','原文链接'];
 }else if(subjects.length===1){
  const t=subjects[0];
  title='可以先查'+t.label+'。';
  next=t.hint||(survey?'先确定想了解哪类人，再看同一份问卷里有无对应题项。':'先看资料说明中的时间与范围，再选一条记录确认是否符合需求。');
  cols=survey?['匿名编号','观测时间',t.label]:['对象','时间',t.label,'资料来源'];
 }else if(subjects.length>1){
  const [x,y]=subjects;
  if(survey){
   title=`可以把“${x.label}”和“${y.label}”放在同一批人里比较。`;
   next='优先使用同一轮调查中的两项回答。两份独立问卷即使同年发布，也不能按行拼成同一个人。';
   cols=['匿名编号','调查年份',...subjects.map(t=>t.label)];
  }else{
   title=`先找“${x.label}”和“${y.label}”都能观察到的范围。`;
   next=subjects.find(t=>t.hint)?.hint||'两份资料能否放在一起，取决于能否识别同一个对象和同一段时间。';
   cols=['观察对象','观测时间',...subjects.map(t=>t.label),'来源'];
  }
 }
 return {title,next,cols,disqualify,questions,uni,student,survey};
}
function extractRelations(q){
 const z=q.trim().replace(/^(?:我(?:想(?:要)?|希望)(?:知道|探究|研究|分析|看看|了解)?|想研究|想了解|研究一下|研究|请问|我很好奇|能不能研究)[一下：:\s]*/,'').replace(/[,，]\s*(?:请|帮我|分析|该怎么|怎么做|如何做|给我).*$/,'').replace(/[？?。!！]+$/,'').slice(0,90);
 const pair=z.match(/^(.{1,32}?)[,，]?\s*对(?:于)?(.{1,32}?)(?:的)?(?:影响|作用|有影响吗|会有影响吗|有什么影响|有何影响)$/)||
 z.match(/^(.{1,26}?)(?:会不会|是否会|是否|会|能否|如何|怎么|能够|可不可以|可以|对)?(?:影响|导致|促进|提升|提高|降低|改变|改善|减少|带来|增加|造成|缓解|决定|使得|让)(.{1,26}?)$/)||
 z.match(/^(.{1,26}?)(?:对|与|和|跟)(.{1,26}?)(?:的影响|有影响吗|之间的关系|之间有什么关系|有什么关系|的关系|有关吗|的关联|有关系吗|相关吗|是否相关)$/)||
 z.match(/^(.{1,22}?)越(.{1,8}?)[,，](.{1,22}?)越(.{1,8}?)$/);
 const clean=s=>s.replace(/^(?:对于|对|了|到|人们的|一个|的)/,'').replace(/(?:是否|会|有没有|能|了|吗|么|呢|的|有关|有关系)$/,'').trim();
 return pair?[clean(pair[1]),clean(pair.length>3?pair[3]:pair[2])].filter(s=>s.length>0):[];
}
function guide(a,ids=[],include=true){
 const q=a.query;
 let topics=include?[...a.subjects]:[];
 if(topics.length>1)topics=topics.filter(t=>t.id!=='sci-paper');
 if(a.scope&&topics.some(t=>t.id==='rd-citygdp'))topics=topics.filter(t=>t.id!=='rd-macro');
 const d=describe(q,topics);
 if(topics[0]?.hint&&fieldPaths.some(t=>t.id===topics[0].id)&&!paperOnly(q)){
  d.title=topics[0].hint;
  d.next=topics.length>1?'先取一小段样本，按日期和观测对象检查能否匹配，再扩大时间范围。':'先核对频率、起止日期和计量单位，再导出所需区间。';
 }
 const hide=new Set([...d.disqualify,...S.exclude]);
 if(d.uni||/我国|中国|国内|小学/.test(q))hide.add('student-study');
 if(d.uni)hide.add('rd-pisa');
 const ctx=evidenceContext(q,{question:q,unit:'',variables:[]});
 const available=s=>s&&fieldAllowed(s,ctx)&&sourcing.eligible(DB.routing.sourceGuards[s.id]||{},q,q)&&!hide.has(s.id)&&!expired(s)&&(!S.only||isPublic(s));
 const named=a.named.filter(available);
 const allSources=[...new Set([...ids,...named.map(s=>s.id),...topics.flatMap(t=>t.sources)])].map(id=>sourceMap.get(id)).filter(available);
 const routes=topics.slice(0,7).map(t=>{
  let choices=[...new Set([...named,...t.sources.map(id=>sourceMap.get(id))])].filter(s=>available(s)&&t.sources.includes(s.id));
  if(t.id==='rd-pisa-score'&&d.uni)choices=[];
  if(['ai-use','learn-eval','social-pets','campus-fauna'].includes(t.id)||d.uni&&t.id==='rd-studytime'){
   choices=[];t={...t,mode:'collect'};
  }
  const title=t.id==='rd-pisa-score'?(q.match(/数学成绩|阅读成绩|科学素养|数学素养|PV\d+MATH/i)?.[0]||t.label):t.label;
  let evidence=t.mode==='collect'?null:sourceProof({name:title,measure:q},ctx,null,[t]);
  // Generated topic labels are not evidence for a raw column.
  if(evidence?.alternatives)evidence=sourcing.schema({name:'',measure:q},[t],ctx.subject,ctx.time);
  if(evidence){
   const correct=sourceMap.get(evidence.source);
   if(evidence.alternatives){
    const bySource=sourceRecords(evidence).filter(p=>available(sourceMap.get(p.source))&&t.sources.includes(p.source));
    choices=[...new Set([...bySource.map(p=>sourceMap.get(p.source)),...choices])];
    evidence=bySource.length?{...bySource[0],bySource}:null;
   }else choices=evidence.status!=='gap'&&available(correct)?[correct]:[];
  }
  const picked=sourceMap.get(S.selection[t.id]);
  if(available(picked)&&!choices.includes(picked))choices.push(picked);
  const active=S.selection[t.id]==='own'?null:choices.find(s=>s.id===S.selection[t.id])||(['proxy','choose','incomplete'].includes(evidence?.status)?null:choices[0]);
  return {t,choices,active,evidence,role:variableRole('',t.label,q,'',t)};
 });
 const selected=routes.map(x=>x.active).filter(Boolean);
 const refs=[...new Set([...ids.map(id=>sourceMap.get(id)).filter(available),...named,...selected,...allSources])];
 if(!topics.length&&!refs.length){
  const pair=extractRelations(q);
  if(pair.length===2){
   d.title='可以先比较“'+pair[0]+'”不同的情况下，“'+pair[1]+'”有没有差别。';
   d.next='还没有匹配到能同时测量这两项的数据。可以先定义两列，导入同一批对象的记录。';
   d.cols=['匿名编号','观测时间',...pair];
  }else{
   d.title='这个问题还缺一条可核实的线索。';
   d.next='可以补充想比较的对象和现象，粘贴相关论文的摘要，或用你手里的表格直接分析。';
   d.cols=[];
  }
  for(const id of ['tech-oa','br-sci','13543612']){
   const s=sourceMap.get(id);if(available(s))refs.push(s);
  }
  d.noMatch=true;
 }
 if(!d.title&&named.length){d.title='资料中提到了 '+named.map(s=>s.name).join('、')+'。';d.next='可直接打开来源，查看收录范围和访问方式。'}
 if(topics.length&&a.range[0]&&a.range[1]&&a.range[0]!==a.range[1]&&topics.some(t=>t.id==='rd-pisa-score')&&!d.uni)d.warning='PISA 2022 是单次调查，不能提供所选区间内逐年追踪的学生记录。';
 if(topics.length&&d.uni&&d.survey&&!d.disqualify.length&&!topics.some(t=>t.id==='ai-use'))d.warning='全国调查中的在校大学生子样本需单独确认，不能直接代表某一所学校。';
 if(a.query.length>260&&named.length){d.title='原文提到 '+named.slice(0,4).map(s=>s.name).join('、')+'。';d.next='下表按文中出现的概念匹配。推荐的其他来源与论文实际使用的来源可能不同。'}
 const localTables=S.exclude.has('xm-book')?[]:cityReferences(q);
 if(localTables.length&&d.noMatch){
  d.title='厦门市统计局有相应的原表。';
  d.next='可打开年鉴核对指标和年份，把需要的表格复制到这里继续比较。';
  refs.length=0;d.noMatch=false;
 }
 return {...d,topics,routes,refs,named,selected,localTables};
}
