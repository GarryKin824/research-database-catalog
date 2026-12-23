// Only model-specific controls. "auto" leaves the provider's settings untouched.
const modelEffort=(()=>{
 const labels={auto:'模型默认',off:'快速回答',minimal:'极轻思考',low:'轻度思考',medium:'标准思考',high:'深度思考',xhigh:'超深思考',max:'最高强度'};
 const short={auto:'默认',off:'快速',minimal:'极轻',low:'轻度',medium:'标准',high:'深度',xhigh:'超深',max:'最高'};
 const spec=(kind,levels,base='medium')=>({kind,levels,base});
 const standard=['low','medium','high'];
 function options(id,name){
  const model=name.toLowerCase().replace(/-\d{4}-\d{2}-\d{2}$/,'');
  const gateway=id==='xmu'||id==='custom';
  if((gateway||id==='deepseek')&&/^deepseek-(?:v4(?:\.1)?-)?(?:flash|pro)(?:-\d+)?$/.test(model))
   return spec('deepseek',['off','low','high','max'],'high');
  if((id==='xmu'&&model==='local')||(gateway&&/^glm-5\.(3|4)(?:-flash)?$/.test(model)))
   return spec('glm',['low','high','max'],'max');
  if((id==='qwen'||gateway)&&/^qwen(?:3(?:\.5|\.6)?|4)?-(?:plus|flash|max)(?:-latest)?$/.test(model))
   return spec('qwen',['off',...standard]);
  if(id==='openai'||gateway){
   if(/^gpt-6(?:\.\d+)?(?:-(?:astra|sol|terra|luna))?$/.test(model))return spec('openai',[...standard,'xhigh']);
   if(/^gpt-5\.[245](?:-mini|-nano)?$/.test(model))return spec('openai',['off',...standard,'xhigh']);
   if(/^gpt-5\.1$/.test(model))return spec('openai',['off',...standard],'off');
   if(/^gpt-5(?:-mini|-nano)?$/.test(model))return spec('openai',['minimal',...standard]);
   if(/^(?:o1|o3(?:-mini)?|o4-mini)$/.test(model))return spec('openai',standard);
  }
  if(id==='claude'){
   if(/^claude-(?:(?:opus|sonnet)-4-6|mythos-preview)(?:-\d+)?$/.test(model))
    return spec('adaptive',[...standard,'max'],'high');
   if(/^claude-(?:opus|sonnet|fable|haiku|mythos)-(?:4-[78]|5(?:-[1-6])?)(?:-\d{8})?$/.test(model))
    return spec('adaptive',[...standard,'xhigh','max']);
   if(/^claude-opus-4-5(?:-\d+)?$/.test(model))return spec('claude',standard,'high');
  }
  if(id==='gemini'){
   if(/^gemini-2\.5-flash/.test(model))return spec('gemini',['off',...standard]);
   if(/^gemini-2\.5-pro/.test(model))return spec('gemini',standard);
   if(/^gemini-3(?:\.1)?-flash/.test(model))return spec('gemini',['minimal',...standard]);
   if(/^gemini-3(?:\.1)?-pro/.test(model))return spec('gemini',['low','high'],'high');
   if(/^gemini-helium/.test(model))return spec('gemini',['minimal',...standard,'xhigh']);
   if(/^gemini-4-(?:neon|hydrogen)/.test(model))return spec('gemini',[...standard,'xhigh']);
   if(/^gemini-4-carbon/.test(model))return spec('gemini',standard);
  }
  return spec('default',[]);
 }
 function params({id,model,effort='auto'}){
  const {levels,kind}=options(id,model);
  if(effort==='auto')return {};
  if(!levels.includes(effort))throw new Error('这个模型不支持该档位，请恢复默认。');
  switch(kind){
   case 'deepseek':case 'glm':
    return effort==='off'?{thinking:{type:'disabled'}}:{thinking:{type:'enabled'},reasoning_effort:effort};
   case 'qwen':
    return effort==='off'?{enable_thinking:false}:{enable_thinking:true,thinking_budget:({low:1024,medium:4096,high:8192})[effort]};
   case 'adaptive':return {thinking:{type:'adaptive'},output_config:{effort}};
   case 'claude':return {output_config:{effort}};
   default:return {reasoning_effort:effort==='off'?'none':effort};
  }
 }
 function limits(c,test){
  const {kind}=options(c.id,c.model);
  const level=c.effort;
  const thinking=level!=='off'&&kind!=='default';
  let tokens=test?(thinking?1500:256):thinking?8192:3600;
  if(c.id==='xmu'&&level==='auto')tokens=test?1500:12288;
  if(!test&&thinking&&['high','xhigh','max'].includes(level))tokens=16384;
  if(!test&&kind==='gemini'&&/^gemini-2\.5/.test(c.model)&&level==='high')tokens=32768;
  const timeout=test?(thinking||c.id==='xmu'?60000:25000):thinking?240000:c.id==='xmu'?180000:90000;
  return {tokens,timeout};
 }
 return Object.freeze({labels,short,options,params,limits});
})();
