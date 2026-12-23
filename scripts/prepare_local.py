"""Public statistical tables and group summaries. No individual rows in output."""
from pathlib import Path
from html.parser import HTMLParser
from io import BytesIO, StringIO
from zipfile import ZipFile
from statistics import mean
from urllib.request import Request, urlopen
import csv
import json
import re
import time
import argparse

ROOT=Path(__file__).resolve().parents[1]
A=ROOT/".agents/skills/research-database-catalog/assets"
BASE="https://tjj.xm.gov.cn/tjnj/publish/2026/HTML/"
UCI="https://archive.ics.uci.edu/static/public/320/student+performance.zip"


class Table(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows=[]
        self.row=[]
        self.cell=None
        self.links={}
        self.a=None

    def handle_starttag(self,tag,attrs):
        if tag=="tr":
            self.row=[]
        if tag in ("td","th"):
            self.cell=[]
        if tag=="a":
            link=dict(attrs).get("href","")
            if re.fullmatch(r"\d+(?:-\d+)+\.html",link):
                self.a=link[:-5]
                self.links[self.a]=""

    def handle_data(self,text):
        if self.cell is not None:
            self.cell.append(text)
        if self.a:
            self.links[self.a]+="".join(text.split())

    def handle_endtag(self,tag):
        if tag in ("td","th") and self.cell is not None:
            self.row.append("".join("".join(self.cell).split()))
            self.cell=None
        if tag=="tr" and self.row:
            self.rows.append(self.row)
        if tag=="a":
            self.a=None


def get(folder,name,url,download):
    f=folder/name
    if not f.exists() and download:
        with urlopen(Request(url,headers={"User-Agent":"PublicDatasetCatalog/2.0"}),timeout=30) as resp:
            f.write_bytes(resp.read())
        time.sleep(.8)
    return f.read_bytes()


def build(folder,download=False):
    folder.mkdir(parents=True,exist_ok=True)
    def table(tid):
        t=Table()
        t.feed(get(folder,'table'+tid,BASE+tid+'.html',download).decode('utf-8-sig'))
        return t.rows
    directory=Table()
    directory.feed(get(folder,"booklist",BASE+"list.htm",download).decode("gb18030"))
    catalog={key:label.removeprefix(key).strip() for key,label in directory.links.items()}
    assert len(catalog)==131
    city={}
    def put(id,name,unit,columns,rows,tid,note,dimension="年份"):
        assert rows and all(len(row)==len(columns)+1 for row in rows)
        assert tid in catalog
        city[id]={"name":name,"unit":unit,"columns":columns,"rows":rows,"tid":tid,"note":note,"dimension":dimension}
    zones=["全市","思明","海沧","湖里","集美","同安","翔安"]
    for tid,key,label,unit in [("1-4-1","pop","常住人口","万人"),("1-4-2","urban","城镇化率","%")]:
        rows=table(tid)
        assert rows[3]==[s+'区' for s in zones[1:]]
        vals=[[int(row[0]),*map(float,row[1:])] for row in rows if row[0].isdigit()]
        assert len(vals)==16
        if key=="pop":
            assert all(abs(r[1]-sum(r[2:]))<.4 for r in vals)
        put(key,label,unit,zones,vals,tid,"分区值取自同一版年鉴。各区保留一位小数，合计与全市数可能有尾差。")
    rows=table("1-2-6")
    assert rows[2][1:]==[s+'区' for s in ['思明','湖里','集美','海沧','同安','翔安']]
    rd=[r for r in rows if re.fullmatch(r'20\d{2}年',r[0])][:23]
    assert len(rd)==23
    put("output","分区生产总值","亿元",["思明","湖里","集美","海沧","同安","翔安"],
        [[int(r[0][:4])]+[int(v)/10000 for v in r[1::2]] for r in rd],"1-2-6","各区当年价总量，不作不变价增长率解释。")
    rows=[r for r in table('1-2-1') if re.fullmatch(r'\d{4}',r[0]) and int(r[0])>=2004]
    assert len(rows)==22 and all(len(r)==8 for r in rows)
    put("gdp","地区生产总值","亿元",["全市","第一产业","第二产业","第三产业"],[[int(r[0])]+[int(v)/10000 for v in r[1:5]] for r in rows],
        "1-2-1","当年价格。2004–2023 年为经济普查后修订数，2025 年为初步核算数。")
    put("pc","人均 GDP","元",["人均 GDP"],[[int(r[0]),int(r[-1])] for r in rows],"1-2-1","按当年价格，2025 年为初步核算数。")
    rows=[r for r in table('1-8-3') if re.fullmatch(r'\d{4}',r[0]) and int(r[0])>=2014]
    put("spend","城镇居民人均收支","元",["可支配收入","消费支出","食品支出"],[[int(r[0]),*map(int,r[1:4])] for r in rows],
        "1-8-3","采用 2014 年城乡一体化改革后的口径，限城镇居民。")
    rows=table('1-5-1')
    pay=[]
    for r in rows:
        if len(r)==6 and r[0].isdigit():
            for k in (0,3):
                if r[k].isdigit() and r[k+2].isdigit() and int(r[k])>=2000:
                    pay.append([int(r[k]),int(r[k+2])])
    put("pay","城镇非私营单位年平均工资","元",["年平均工资"],sorted(pay),
        "1-5-1","统计对象为城镇非私营单位。与全市居民收入和毕业生起薪口径不同。")
    rows=table('9-6')
    assert rows[2][2]=="厦门大学" and rows[7][0]=="毕业生数" and rows[19][0]=="在校生数"
    for key,school,n in [("xmu","厦门大学",2),("college","全市普通高等学校",1)]:
        put(key,school,"人",["在校生","招生","毕业生","女生","专任教师"],
            [[year]+[int(rows[i+shift][n]) for i in (9,8,7,10,12)] for year,shift in [(2024,10),(2025,0)]],
            "9-6","按年鉴普通高等学校口径。女生为在校生的子集，专任教师为教职工的子集。")
    months=["一月","二月","三月","四月","五月","六月","七月","八月","九月","十月","十一月","十二月"]
    for tid,key,title,unit,labels,cols in [
        ("1-1-3","temp","岛内月均气温","°C",["平均气温","平均最高气温","平均最低气温"],[1,2,3]),
        ("1-1-4","rain","岛内月降雨量","毫米",["降雨量","单日最大降雨量"],[2,3]),
        ("1-1-4","rain_days","岛内月降雨日数","天",["降雨日数"],[1]),
        ("1-7-2","house","住宅销售价格指数","",["新房同比","二手房同比","新房环比","二手房环比"],[1,3,2,4])]:
        t=table(tid)
        values=[[months.index(row[0])+1]+[float(row[i]) for i in cols] for row in t if row[0] in months]
        assert len(values)==12
        put(key,title,unit,labels,values,tid,("以上年同月或上月为 100，指数不同于成交单价。" if key=="house" else "统计范围限厦门岛内。")+" 仅含 2025 年。","月份")
        if key!="house":
            city[key]["annual"]=[float(row[cols[0]]) for row in t if row[0]=="全年"][0]
    for tid,key,label,unit,i,note in [
        ("9-15","cinema","电影院观众数","千人",8,"仅统计电影院，不含独立核算的放映队。"),
        ("9-13","books","公共图书馆藏书","万册",6,"指厦门市公共图书馆藏书，不含高校图书馆。"),
        ("9-13","readers","实际持证活跃读者","万人",7,"公共图书馆实际持证活跃读者，区别于累计进馆人次。")]:
        t=table(tid)
        put(key,label,unit,[label],[[2024,float(t[i][4 if key=="cinema" else 3])],[2025,float(t[i][2])]],tid,note)
    for id in ["pop","output"]:
        source=city[id]
        def total(areas,row):
            return round(sum(row[1+source["columns"].index(area)] for area in areas),4)
        rows=[[r[0],total(["思明","湖里"],r),total(["集美","海沧","同安","翔安"],r)] for r in source["rows"]]
        put("island_"+id,("常住人口" if id=="pop" else "生产总值")+" · 岛内外",source["unit"],["岛内","岛外"],rows,
            source["tid"],"按行政区加总。岛内含思明、湖里，岛外含集美、海沧、同安、翔安。"+source["note"])
    bulletins={'2025': 'https://tjj.xm.gov.cn/tjzl/ndgb/202603/t20260325_2991064.htm', '2024': 'https://tjj.xm.gov.cn/tjzl/ndgb/202503/t20250326_2924164.htm', '2023': 'https://tjj.xm.gov.cn/tjzl/ndgb/202403/t20240320_2829912.htm', '2022': 'https://tjj.xm.gov.cn/tjzl/ndgb/202303/t20230321_2726562.htm', '2021': 'https://tjj.xm.gov.cn/tjzl/ndgb/202203/t20220322_2636525.htm', '2020': 'https://tjj.xm.gov.cn/tjzl/ndgb/202103/t20210319_2525636.htm', '2019': 'https://tjj.xm.gov.cn/tjzl/ndgb/202003/t20200320_2433283.htm'}
    visits=[]
    for year,link in sorted(bulletins.items()):
        source=get(folder,"xm"+year,link,download).decode('utf-8-sig')
        body=re.sub(r"\s|<[^>]*>|&nbsp;", "",source)
        v=re.search(r"全年接待国内外游客([0-9.]+)万人次",body)
        if not v:raise ValueError("Missing visitors "+year)
        visits.append([int(year),float(v[1])])
    city["visits"]={"name":"接待国内外游客","unit":"万人次","columns":["游客量"],"rows":visits,
                    "links":bulletins,"dimension":"年份","note":"按历年公报原值列示。2021 年起调查制度与比较基数有调整，公报同比增速不能直接用相邻两年原值复算。人次包含重复到访。"}
    classes={}
    with ZipFile(BytesIO(get(folder,"student.zip",UCI,download))) as outer:
        with ZipFile(BytesIO(outer.read("student.zip"))) as z:
            for filename,name in [("mat","数学"),("por","葡萄牙语")]:
                students=list(csv.DictReader(StringIO(z.read("student-"+filename+".csv").decode()),delimiter=';'))
                result={}
                for feature,groups,heading in [
                    ("studytime",{"1":"不足 2 小时","2":"2–5 小时","3":"5–10 小时","4":"超过 10 小时"},"每周学习时间"),
                    ("traveltime",{"1":"不足 15 分","2":"15–30 分","3":"30 分以上"},"上学路程用时"),
                    ("internet",{"no":"无网络","yes":"有网络"},"家中能否上网"),
                    ("goout",{str(k):str(k)+" 级" for k in range(1,6)},"与朋友外出频率"),
                    ("absences",{"0":"从未缺席","1":"1–5 次","2":"6–10 次","3":"11 次及以上"},"缺席次数")]:
                    def group(row):
                        if feature=="traveltime" and row[feature]=="4":return "3"
                        if feature!="absences":return row[feature]
                        n=int(row[feature])
                        return str(sum(n>=i for i in (1,6,11)))
                    out=[]
                    for k,label in groups.items():
                        vals=[int(r["G3"]) for r in students if group(r)==k]
                        assert len(vals)>=10
                        out.append([label,mean(vals),len(vals)])
                    assert sum(r[2] for r in out)==len(students)
                    result[feature]={"label":heading,"rows":out}
                classes[filename]=dict(name=name,n=len(students),features=result)
    data=dict(catalog=catalog,base=BASE,city=city,student=classes)
    print(len(catalog),len(city),{k:v['n'] for k,v in classes.items()})
    (A/"local.json").write_text(json.dumps(data,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf8")


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("folder",type=Path)
    parser.add_argument("--download",action="store_true")
    args=parser.parse_args()
    build(args.folder,args.download)
