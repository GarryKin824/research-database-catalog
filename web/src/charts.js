function axisNumber(x){
 if(Math.abs(x)>=1e12)return fmt(x/1e12,1)+'万亿';
 if(Math.abs(x)>=1e8)return fmt(x/1e8,1)+'亿';
 if(Math.abs(x)>=1e4)return fmt(x/1e4,1)+'万';
 return fmt(x,3);
}
function axis(vals,num,zero=false){
 const lo=vals.reduce((a,b)=>Math.min(a,b),Infinity),hi=vals.reduce((a,b)=>Math.max(a,b),-Infinity);
 const range=(hi-lo)||Math.abs(hi)*.24||1;
 const rough=range/num, base=Math.pow(10,Math.floor(Math.log10(rough)));
 let step=([1,2,2.5,5,10].find(n=>n*base>=rough)||10)*base;
 const min=zero&&lo>=0?0:Math.floor((lo-(lo===hi?range/2:0))/step)*step;
 const max=Math.ceil((hi+(lo===hi?range/2:0))/step)*step;
 return {min,max,ticks:seq(0,Math.min(12,Math.round((max-min)/step))).map(n=>+(min+n*step).toPrecision(11))};
}
const colors=['#1368a8','#c76238','#248474','#7b57a4','#b6841f','#497a46'];
const tint=(i)=>colors[i%colors.length];
function chartSVG(r,width){
 const W=Math.max(252,Math.round(width)),sm=W<535;
 const bars=r.shape==='bars',scatter=r.shape==='scatter';
 const points=r.points;
 const H=bars?Math.max(116,points.length*(sm?33:35)+16):sm?260:292;
 const marks=[];
 let content='';
 const txt=(x,y,str,anchor='start',sz=12,fill='#556b78')=>`<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${fill}" font-size="${sz}">${esc(str)}</text>`;
 const line=(x,y,u,v,c='#e3e9ec',w=1,other='')=>`<path d="M${x} ${y}L${u} ${v}" stroke="${c}" stroke-width="${w}" fill="none" ${other}/>`;
 const dot=(x,y,c,R=3.5)=>`<circle cx="${x}" cy="${y}" r="${R}" fill="${c}" stroke="#fff" stroke-width="1.3"/>`;
 if(bars){
  const left=Math.min(sm?Math.max(80,Math.min(106,W*.34)):158,Math.max(...points.map(([k])=>String(k).length*13))+16);
  const gap=H/points.length,max=Math.max(.00001,...points.map(x=>Math.abs(x[1]))),right=sm?64:115;
  const pos=points.some(x=>x[1]<0)?(W-left-right)/2:0;
  points.forEach(([k,v],i)=>{
   const y=(i+.5)*gap,len=(W-left-right-pos)*v/max;
   const maxChars=sm?Math.floor((left-6)/11.5):11;const label=String(k).length>maxChars?String(k).slice(0,maxChars-1)+'…':String(k);
   content+=txt(left-10,y+4,label,'end',sm?11.5:13);
   content+=`<rect x="${left+pos+Math.min(0,len)}" y="${y-8}" width="${Math.abs(len)}" height="16" rx="2.5" fill="${i===0?'#176ba4':'#80aec7'}"/>`;
   content+=txt(left+pos+Math.max(0,len)+8,y+4,r.kind==='student'?fmt(v):axisNumber(v),'start',sm?11.5:12.5,'#173d56');
   marks.push({x:left+pos+len,y,title:k,lines:[amount(v,r.unit)]});
  });
 }else{
  const ya=axis(scatter?points.map(e=>e[2]):points.flatMap(e=>e.slice(1)).filter(valid),5);
  const lpad=Math.max(sm?36:42,...ya.ticks.map(v=>axisNumber(v).length*8+13));
  const x0=+points[0][0],x1=+points.at(-1)[0];
  const xa=scatter?axis(points.map(e=>e[1]),sm?3:6):{min:x0,max:x1,ticks:[]};
  const top=14,bottom=H-(scatter?57:34),right=W-(scatter?30:20);
  const x=v=>xa.max===xa.min?(right+lpad)/2:lpad+(v-xa.min)*(right-lpad)/(xa.max-xa.min);
  const y=v=>top+((ya.max-v)/(ya.max-ya.min||1))*(bottom-top);
  for(const v of ya.ticks){
   content+=line(lpad,y(v),right,y(v),v===0?'#b9cbd5':'#e6ecef')+txt(lpad-10,y(v)+4,axisNumber(v),'end',sm?11:12);
  }
  if(scatter){
   const every=Math.max(1,Math.ceil(xa.ticks.length/(sm?4:8)));
   xa.ticks.forEach((v,i)=>{if(i%every===0)content+=txt(x(v),bottom+22,axisNumber(v),'middle',sm?10:12)});
   content+=txt((right+lpad)/2,H-6,r.labels[0]+'（'+r.xUnit+'）','middle',12);
   for(const [k,u,v] of points){
    const a=x(u),b=y(v);
    content+=`<circle cx="${a}" cy="${b}" r="${points.length>100?3.6:4.4}" fill="#166da5" fill-opacity=".67" stroke="#fff" stroke-width=".6"/>`;
    marks.push({x:a,y:b,title:r.monthly?k+" 月":k,lines:[r.labels[0]+'  '+amount(u,r.xUnit),r.labels[1]+'  '+amount(v,r.yUnit)]});
   }
  }else{
   const ticks=Math.min(points.length,Math.max(2,Math.floor((right-lpad)/(sm?57:83))+1));
   for(let i=0;i<ticks;i++){
    const v=+points[Math.round(i*(points.length-1)/(ticks-1||1))][0];
    content+=txt(x(v),bottom+24,String(v)+(r.monthly?'月':''),'middle',sm?11:12);
   }
   r.labels.forEach((name,j)=>{
    let d='',prev=false;let markers='';
    for(let i=0;i<points.length;i++){
     const row=points[i],v=row[j+1],a=x(row[0]);
     if(!valid(v)){prev=false;continue}
     const b=y(v);
     const edge=!prev||!valid(points[i+1]?.[j+1]);
     d+=(prev?'L':'M')+a.toFixed(2)+' '+b.toFixed(2);prev=true;
     if(edge||points.length<=14)markers+=dot(a,b,tint(j),edge?4:3);
    }
    content+=`<path d="${d}" fill="none" stroke="${tint(j)}" stroke-width="2.35" stroke-linecap="round" stroke-linejoin="round"/>${markers}`;
   });
   points.forEach(([k,...cols])=>marks.push({x:x(k),y:cols.some(valid)?y(cols.find(valid)):bottom,title:r.monthly?k+' 月':k,lines:cols.map((v,i)=>r.labels[i]+'  '+(valid(v)?amount(v,r.unit,3):'缺测'))}));
  }
 }
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(r.name+'。'+r.head)}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Microsoft YaHei, PingFang SC, sans-serif">${content}</svg>`;
 return {svg,marks,width:W,height:H};
}
function paint(){
 const el=$('plot'),r=S.report;if(!el||!r||r.empty||!r.points?.length)return;
 const result=chartSVG(r,el.clientWidth);
 el.innerHTML=result.svg+'<i class="guide"></i><div class="tooltip" hidden></div>';
 const tip=el.querySelector('.tooltip'),guide=el.querySelector('.guide');
 let cursor=-1;
 const show=i=>{
  const m=result.marks[i];if(!m)return;
  cursor=i;
  tip.hidden=false;
  tip.innerHTML='<b>'+esc(m.title)+'</b>'+m.lines.map(v=>'<div>'+esc(v)+'</div>').join('');
  tip.style.left=Math.max(0,Math.min(result.width-tip.offsetWidth,m.x+10>result.width-tip.offsetWidth?m.x-tip.offsetWidth-9:m.x+10))+'px';
  tip.style.top=Math.min(Math.max(0,m.y-tip.offsetHeight-9),result.height-tip.offsetHeight)+'px';
  guide.style.left=m.x+'px';guide.style.display=r.shape==='line'?'block':'none';
 };
 el.onpointermove=el.onpointerdown=e=>{
  const box=el.getBoundingClientRect(),x=e.clientX-box.x,y=e.clientY-box.y;
  let best=Infinity,idx=-1;
  result.marks.forEach((m,i)=>{
   const d=r.shape==='scatter'?Math.hypot(m.x-x,m.y-y):r.shape==='bars'?Math.abs(m.y-y):Math.abs(m.x-x);
   if(d<best){idx=i;best=d}
  });
  if(r.shape==='scatter'&&best>35)hide();else show(idx);
 };
 const hide=()=>{tip.hidden=true;guide.style.display='none'};
 el.onblur=el.onpointerleave=hide;
 el.onkeydown=e=>{
  if(e.key==='Escape')hide();
  if(!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();show(Math.max(0,Math.min(result.marks.length-1,cursor+(['ArrowRight','ArrowDown'].includes(e.key)?1:-1))));
 };
}
let resizeTimer;
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(paint,60)});
function plotExport(r){
 const {svg,height}=chartSVG(r,890);
 const legend=r.shape==='line'?r.labels.map((n,i)=>`<tspan fill="${tint(i)}">● ${esc(n)}　</tspan>`).join(''):esc(r.shape==='scatter'?r.labels[1]+'（'+r.yUnit+'）':r.unit);
 const text=(x,y,c,size=14)=>`<text x="${x}" y="${y}" fill="#203d56" font-size="${size}">${c}</text>`;
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 ${height+170}" width="960" height="${height+170}" font-family="Microsoft YaHei, PingFang SC, sans-serif">
 <rect width="100%" height="100%" fill="white"/>${text(35,42,esc(r.name+'  '+(r.shape==='line'&&r.unit?'（'+r.unit+'）':'')),22)}
 ${text(35,76,legend)}<g transform="translate(35,90)">${svg}</g>
 ${text(35,height+129,esc(r.owner+(r.periodLabel?'  ·  '+r.periodLabel:r.left?'  ·  '+spanText(r.left,r.right):'')+'  ·  鹭问'),14)}</svg>`;
}
