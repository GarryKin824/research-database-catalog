// Check the source links in the About dialog and in actual offline results.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const cases=[
 ['厦门岛内和岛外，哪里的人口增长更快？','厦门年鉴','tjj.xm.gov.cn','厦门年鉴'],
 ['中学生每周学习越久，数学成绩就越好吗？','Student Performance','doi.org','Cortez'],
 ['中国和日本的预期寿命差距缩小了吗？','世界银行','data.worldbank.org','CC BY 4.0'],
 ['厦门历年的降水量','NOAA','www.ncei.noaa.gov','Menne'],
 ['厦门海平面从 1954 到 2003 年如何变化','PSMSL','psmsl.org','Holgate'],
 ['1992 至 2025 年每年发现多少颗系外行星','NASA Exoplanet Archive','exoplanetarchive.ipac.caltech.edu','Christiansen'],
 ['1929 至 2025 年 MoMA 每年新入藏多少作品','MoMA','github.com','CC0']
];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_FOR_TESTING,headless:true});
 try{
  const page=await browser.newPage({viewport:{width:375,height:812}}),errors=[];
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>errors.push(e.message));
  const click=act=>page.locator('[data-act="'+act+'"]:visible').last().click();
  await page.goto(pathToFileURL(path.resolve(__dirname,'../../docs/index.html')).href);
  await click('about');
  const about=page.locator('#detailBody');
  assert.deepEqual(await about.locator('a').allTextContents(),['厦大图书馆数据库导航']);
  assert.equal(new URL(await about.locator('a').getAttribute('href')).host,'library.xmu.edu.cn');
  for(const [,name] of cases)assert(!(await about.innerText()).includes(name));
  await click('dismiss');
  for(const [q,name,host,credit] of cases){
   await page.fill('#q',q);await page.click('.submit');
   const links=page.locator('.computed .source-links');
   const text=await links.innerText();
   assert(text.includes(name)&&text.includes(credit),text);
   for(const [,other] of cases)if(other!==name)assert(!text.includes(other),text);
   assert.equal(new URL(await links.locator('a').first().getAttribute('href')).host,host);
   for(const type of ['json','plan']){
    await click('download');
    const next=page.waitForEvent('download');await click(type);
    const body=fs.readFileSync(await (await next).path(),'utf8');
    assert(body.includes(host),name+' '+type);
    if(type==='plan'||credit!==name)assert(body.includes(credit),credit+' '+type);
   }
   await click('home');
  }
  assert.deepEqual(errors,[]);
  console.log('About contains only XMU Library. All seven reports, Markdown and JSON exports use their own references.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
