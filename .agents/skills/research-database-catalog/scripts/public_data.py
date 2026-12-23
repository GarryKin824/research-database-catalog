"""Read local public aggregates or explicitly request a World Bank refresh."""
import csv
import json
from datetime import date
from pathlib import Path
from regions import local_result
from urllib.request import Request, urlopen
from urllib.parse import urlencode

from atlas_data import series, local_data

TIMESETS = ("world","weather","sea","planet","museum","xiamen","student")
WEATHER = {"avg":("年平均气温","°C","t"), "mm":("年降水量","毫米","p"),
           "warm":("日均气温达标天数","天","t"),"hot":("最高气温达标天数","天","h"),
           "wet":("日降水达标天数","天","p")}
CUTS = {"warm":list(range(15,37)),"hot":list(range(25,42)),"wet":[0.1,1,5,10,25,50,100]}
DEFAULTS = {"warm":25, "hot":35, "wet":1}


def available():
    local=local_data()
    return dict(datasets=list(TIMESETS),xiamen={k:dict(name=t["name"],unit=t["unit"],dimension=t["dimension"],
                    start=2025 if t["dimension"]=="月份" else t["rows"][0][0],end=2025) for k,t in local["city"].items()},
                student=dict(course={k:t["name"] for k,t in local["student"].items()},
                    feature={k:t["label"] for k,t in local["student"]["mat"]["features"].items()}),
                weather={"modes":{k:v[0] for k,v in WEATHER.items()},"thresholds":CUTS})


def parts(values):
    if not values:
        return []
    if isinstance(values,str):
        values=[values]
    return list(dict.fromkeys(word.strip() for cell in values for word in cell.replace("，",",").split(",") if word.strip()))


def items(query=""):
    w=series()["world"]
    q=query.casefold().strip()
    return [dict(id=k,label=v["label"],unit=v["unit"],note=v["note"],original=v["original"],
                 source="https://data.worldbank.org/indicator/"+k, updated=v["updated"])
            for k,v in w["series"].items() if not q or any(q in s.casefold() for s in
            [k,v["label"],v["original"],*v["words"]])]


def list_places(query=""):
    w=series()["world"]
    return [{"id":k,"name":v,"english":w["english"][k]} for k,v in w["names"].items()
            if query.casefold().strip() in (k+" "+v+" "+w["english"][k]).casefold()]


def codes(values,names,all_allowed=False):
    result=[]
    for name in parts(values):
        if all_allowed and name.upper()=="ALL":
            return [key for key in names if key!="WLD"]
        if name.upper() in names:
            k=name.upper()
        else:
            k=next((k for k,v in names.items() if name.casefold()==v.casefold()),None)
        if not k:
            raise ValueError(f"未收录的代码或名称 {name}")
        if k not in result:
            result.append(k)
    return result


def wdi_live(place_ids,ids,start,end):
    """Call only the official WDI endpoint, with already-validated identifiers."""
    w=series()['world']
    if (not set(place_ids)<=set(w["names"]) or not set(ids)<=set(w["series"]) or
            not (1960<=start<=end<=date.today().year) or len(place_ids)>40 or len(ids)>10):
        raise ValueError("实时模式每批最多 40 个经济体和 10 个指标，从 1960 年起。")
    base="https://api.worldbank.org/v2/country/"+";".join(place_ids)+"/indicator/"+";".join(ids)
    result={}
    stamp=None
    for page in range(1,51):
        url=base+"?"+urlencode(dict(format="json", source=2,date=f"{start}:{end}",per_page=5000,page=page))
        req=Request(url,headers={"User-Agent":"PublicDatasetCatalog/2.0"})
        with urlopen(req, timeout=35) as response:
            payload=json.load(response)
        if len(payload)!=2 or not isinstance(payload[0],dict) or not isinstance(payload[1],list):
            raise ValueError("上游没有返回完整数据。不会用离线快照冒充实时结果。")
        head,rows=payload
        if page!=int(head.get("page",0)) or int(head["pages"])>50:
            raise ValueError("上游分页不完整")
        if stamp and head.get("lastupdated")!=stamp:
            raise ValueError("上游版本发生变化，请重新取数。")
        stamp=head.get("lastupdated")
        for row in rows:
            c,k,yr=row["countryiso3code"],row["indicator"]["id"],int(row["date"])
            if c in place_ids and k in ids and start<=yr<=end:
                result[(c,yr,k)]=row["value"]
        if page>=int(head["pages"]):
            break
    if len(result)!=len(place_ids)*len(ids)*(end-start+1):
        raise ValueError("上游返回的经济体、指标或年份不全，请缩小范围重试。")
    return result,stamp


def query_data(dataset="world",countries=None,indicators=None,start=None,end=None,
               mode=None,threshold=None,live=False,measure=None,course=None,feature=None,compare=None):
    records=series()
    if dataset not in TIMESETS:
        raise ValueError("未知数据集")
    if live and dataset!="world":
        raise ValueError("仅 world 支持 --live")
    for n in (start,end):
        if n is not None and (type(n) is not int or not 1800<=n<=2200):
            raise ValueError("年份超出 1800 到 2200")
    if start is not None and end is not None and start>end:
        raise ValueError("开始年份应不晚于结束年份。")
    meta=dict(dataset=dataset,retrieved=records["asof"],mode="live" if live else "snapshot")
    if dataset!="weather" and (mode is not None or threshold is not None):
        raise ValueError("mode 和 threshold 只用于 weather")
    if dataset!="world" and (countries or indicators):
        raise ValueError("countries 与 indicators 只用于 world")
    if dataset in ("xiamen","student"):
        return local_result(dataset,meta,measure,course,feature,start,end,compare)
    if measure or course or feature or compare:
        raise ValueError("measure 用于 xiamen，course、feature 用于 student")
    src=records[dataset]
    if dataset=="world":
        ids=codes(indicators,{k:v["label"] for k,v in src["series"].items()},True)
        places=codes(countries,src["names"],True)
        if not ids or not places:
            raise ValueError("world 需要 countries 和 indicators。可使用 ALL，代表全部经济体或全部指标。")
        lo,hi=src["start"],date.today().year if live else src["end"]
        beg=max(start or lo,lo)
        last=min(end or hi,hi)
        if beg>last:
            raise ValueError(f"可用数据区间 {lo}–{hi}")
        if live:
            remote,updated=wdi_live(places,ids,beg,last)
            meta.update(retrieved=date.today().isoformat(),updated=updated)
        cols=["ISO3","经济体","年份",*ids]
        rows=[]
        for country in places:
            for year in range(beg,last+1):
                values=[remote[(country,year,k)] if live else
                        (src["series"][k]["data"].get(country) or [None]*(src["end"]-lo+1))[year-lo] for k in ids]
                rows.append([country,src["names"][country],year,*values])
        meta.update(indicators=[obj for obj in items() if obj['id'] in ids],
                    nulls={k:sum(row[i] is None for row in rows) for i,k in enumerate(ids,3)},
                    note="World Bank, WDI, CC BY 4.0。空值不是零。")
    else:
        meta['source']=src["url"]
        if dataset=="weather":
            mode=mode or "warm"
            if mode not in WEATHER:
                raise ValueError("mode 需要 avg、warm、hot、wet 或 mm")
            threshold=DEFAULTS.get(mode) if threshold is None else threshold
            if threshold is not None and threshold not in CUTS.get(mode,[]):
                raise ValueError("所选指标不支持该阈值。")
            label,unit,count=WEATHER[mode]
            qualifier=("" if threshold is None else f" ≥ {threshold:g}"+(" mm" if mode=="wet" else "°C"))
            cols=["年份",label+qualifier+"（"+unit+"）","有效日","全年日"]
            rows=[]
            for t in src["rows"]:
                val=None
                if t[count]==t["n"]:
                    val=t[mode][CUTS[mode].index(threshold)] if threshold is not None else t[mode]
                rows.append([t["year"],val,t[count],t["n"]])
            meta.update(station="CHM00059134",last_day=src["end"],measurement=mode,threshold=threshold,
                        note="厦门站。只计算完整年。2013 年起日均温来源和测量方式改变，暖热日数与气象夏季长度不同。")
        elif dataset=="sea":
            cols=["年份","年均相对海平面（RLR 毫米）","插补标记"]
            rows=src["rows"]
            meta['note']="PSMSL 厦门站 727，RLR 年均海平面。Y 标记保留在表内。"
        else:
            cols=["年份",*src["labels"],"合计"]
            rows=[[*row,sum(row[1:])] for row in src["rows"]]
            meta['note']=("MoMA 按入藏年份，不计未标注日期的项目。" if dataset=="museum" else
                          "NASA Exoplanet Archive 按发现年份和方法分类。")
        lo,hi=rows[0][0],rows[-1][0]
        beg,last=max(lo,start or lo),min(hi,end or hi)
        rows=[row for row in rows if beg<=row[0]<=last]
        if not rows:
            raise ValueError(f"该记录的可用区间为 {lo}–{hi} 年。")
    meta.update(start=beg,end=last,clipped=bool(start and start<lo or end and end>hi))
    return dict(meta=meta,columns=cols,row_count=len(rows),rows=rows)


def page(table,limit=100,offset=0):
    if not 1<=limit<=500 or offset<0:
        raise ValueError("limit 应为 1–500，offset 应非负。")
    total=table["row_count"]
    return {**table,"rows":table["rows"][offset:offset+limit],"offset":offset,
            "next_offset":offset+limit if offset+limit<total else None}


def export(table,path):
    target=Path(path)
    if target.suffix.lower() not in (".csv",".json"):
        raise ValueError("导出文件请使用 .csv 或 .json 后缀。")
    with target.open("x",encoding="utf-8-sig" if target.suffix.lower()==".csv" else "utf-8",newline="") as out:
        if target.suffix.lower()==".csv":
            writer=csv.writer(out)
            writer.writerow(table["columns"])
            writer.writerows(table["rows"])
        else:
            json.dump(table,out,ensure_ascii=False,allow_nan=False)
    return {k:v for k,v in table.items() if k!="rows"}|{"saved":target.name}
