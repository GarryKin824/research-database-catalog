"""Rebuild only the public, aggregated series. Python 3.10+, no third-party packages."""
from pathlib import Path
import argparse
import calendar
import csv
import json
import math
import re
from collections import Counter, defaultdict
from datetime import date
from urllib.request import urlopen, Request
from urllib.parse import urlencode
import shutil
import time

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / ".agents/skills/research-database-catalog/assets"
WORLD = "https://api.worldbank.org/v2/"
NCEI = "https://www.ncei.noaa.gov/data/global-historical-climatology-network-daily/access/CHM00059134.csv"
SKY = ("https://exoplanetarchive.ipac.caltech.edu/TAP/sync?query=select+disc_year,discoverymethod,"
       "count(*)+as+n+from+pscomppars+group+by+disc_year,discoverymethod&format=csv")
ART = "https://media.githubusercontent.com/media/MuseumofModernArt/collection/main/Artworks.csv"
TIDE = "https://psmsl.org/data/obtaining/rlr.annual.data/727.rlrdata"


def measures():
    return [line.split("\t") for line in (ASSETS/"measures.tsv").read_text(encoding="utf-8-sig").splitlines() if line.strip()]


def urls():
    out = {"countriesCN": WORLD+"zh/country?format=json&per_page=400",
           "countries": WORLD+"country?format=json&per_page=400",
           "indicators": WORLD+"indicator?source=2&format=json&per_page=5000",
           "rain": NCEI, "psmsl": TIDE, "art": ART, "nasa": SKY}
    for code, *_ in measures():
        out["wb_"+code] = WORLD+"country/all/indicator/"+code+"?format=json&date=1960:2025&per_page=25000&source=2"
    return out


def fetch(raw):
    raw.mkdir(parents=True, exist_ok=True)
    for name, url in urls().items():
        dest = raw/name
        if dest.exists():
            continue
        print("Downloading", name, flush=True)
        partial = dest.with_suffix(dest.suffix+".part")
        with urlopen(Request(url, headers={"User-Agent":"PublicDatasetCatalog/2.0"}),timeout=120) as response, partial.open("wb") as f:
            shutil.copyfileobj(response, f)
        partial.replace(dest)
        time.sleep(0.5)


def climate(raw):
    marks = defaultdict(lambda: {key: [] for key in ("TAVG","PRCP","TMAX")})
    versions = defaultdict(set)
    dates = set()
    with (raw/"rain").open(encoding="utf-8-sig",newline="") as f:
        for row in csv.DictReader(f):
            day = date.fromisoformat(row["DATE"])
            assert row["STATION"] == "CHM00059134" and day not in dates
            dates.add(day)
            for key in ("TAVG","PRCP","TMAX"):
                val = row[key].strip()
                flags = row[key+"_ATTRIBUTES"].split(",")
                if val and int(val)!=-9999 and len(flags)>=3 and not flags[1].strip() and not (key=="PRCP" and flags[0]=='D'):
                    marks[day.year][key].append(int(val))
                    if key=="TAVG":
                        versions[day.year].add(flags[2])
    rows = []
    for year, metrics in sorted(marks.items()):
        expect = 366 if calendar.isleap(year) else 365
        temp, rain, high = (metrics[k] for k in ("TAVG","PRCP","TMAX"))
        def estimates(values, cuts):
            return [sum(1 for x in values if x>=threshold) for threshold in cuts] if values else []
        rows.append({"year":year,"n":expect,"t":len(temp),"p":len(rain),"h":len(high),
                     "avg":round(sum(temp)/(10*len(temp)),4) if temp else None,
                     "mm":round(sum(rain)/10,2) if rain else None,
                     "warm":estimates(temp,range(150,361,10)),
                     "hot":estimates(high,range(250,411,10)),
                     "wet":estimates(rain,[1,10,50,100,250,500,1000]),"v":sorted(versions[year])})
    assert rows and min(dates).year<=1960
    return {"rows":rows,"end":max(dates).isoformat(),"url":NCEI}


def level(raw):
    data = []
    for line in (raw/"psmsl").read_text(encoding="utf-8-sig").splitlines():
        y, mm, flag, qc = [c.strip() for c in line.split(";")]
        if int(mm)!=-99999 and qc=="000":
            data.append([int(y),int(mm),flag])
    assert data
    return {"rows":data,"url":TIDE}


def archive(raw, nasa, latest):
    values = Counter()
    groups = {"Transit":"凌星法","Radial Velocity":"视向速度法","Imaging":"直接成像","Microlensing":"引力微透镜"} if nasa else {
        "Photograph":"摄影","Print":"版画","Illustrated Book":"插图书","Drawing":"素描","Painting":"绘画","Sculpture":"雕塑",
        "Architecture":"建筑","Design":"设计","Video":"录像","Installation":"装置"}
    ignored = 0
    with (raw/("nasa" if nasa else "art")).open(encoding="utf-8-sig",newline="") as f:
        for r in csv.DictReader(f):
            stamp = r["disc_year"] if nasa else r["DateAcquired"][:4]
            if not stamp.isdigit() or not (1900<=int(stamp)<=latest):
                ignored+=1
                continue
            mode = r["discoverymethod" if nasa else "Classification"]
            values[(int(stamp),groups.get(mode,"其他"))] += int(r["n"]) if nasa else 1
    first = min(k[0] for k in values)
    assert first < latest
    labels = list(groups.values()) + ["其他"]
    return dict(labels=labels,rows=[[y]+[values[y,k] for k in labels] for y in range(first,latest+1)],
                url=SKY if nasa else "https://github.com/MuseumofModernArt/collection",omitted=ignored)


def world(raw):
    def load(filename):
        head, body = json.loads((raw/filename).read_text(encoding="utf-8-sig"))
        if head["pages"]!=1 or head["total"]!=len(body):
            raise ValueError(f"Incomplete World Bank result for {filename}")
        return head, body
    economies = {r['id']:r['name'] for r in load("countriesCN")[1] if r["region"]["id"]!="NA" or r["id"]=="WLD"}
    cn = {"KOR":"韩国","PRK":"朝鲜","RUS":"俄罗斯","EGY":"埃及","IRN":"伊朗","HKG":"中国香港","MAC":"中国澳门",
          "VNM":"越南","VEN":"委内瑞拉","YEM":"也门","CZE":"捷克","WLD":"世界","USA":"美国","TUR":"土耳其"}
    economies.update({k:v for k,v in cn.items() if k in economies})
    english = {r["id"]:r["name"] for r in load("countries")[1] if r["id"] in economies}
    indicators = {r["id"]:r for r in load("indicators")[1]}
    items = {}
    for code, label, unit, words, note in measures():
        head, body = load("wb_"+code)
        rows = defaultdict(lambda: [None]*66)
        for entry in body:
            sid, year, val = entry["countryiso3code"], int(entry["date"]),entry["value"]
            if sid not in economies or val is None:
                continue
            assert entry["indicator"]["id"]==code and 1960<=year<=2025 and math.isfinite(val)
            assert rows[sid][year-1960] is None
            rows[sid][year-1960] = int(val) if val==int(val) else val
        assert len(rows)>10
        items[code] = dict(label=label, unit=unit, words=words.split("|"), note=note, original=indicators[code]["name"],
                           updated=head["lastupdated"], data=rows)
    return dict(start=1960,end=2025,names=economies,english=english,series=items)


def prepare(raw, stamp):
    latest = min(date.fromisoformat(stamp).year-1,2025)
    data = dict(asof=stamp, weather=climate(raw), sea=level(raw), planet=archive(raw,True,latest),
                museum=archive(raw,False,latest), world=world(raw))
    out = ASSETS / "series.json"
    out.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n",encoding="utf8")
    print("Series:",len(data["world"]["series"]),"Economies:",len(data["world"]["names"])-1,"Bytes:",out.stat().st_size)
    for k in ("sea","planet","museum"):
        print(k, data[k]["rows"][0][0],data[k]["rows"][-1][0],sum(sum(r[1:]) for r in data[k]["rows"]) if k!="sea" else len(data[k]["rows"]))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cache", type=Path)
    ap.add_argument("--download",action="store_true",help="Download missing public files. Use an empty directory for a fresh version.")
    ap.add_argument("--as-of",required=True,help="Collection date YYYY-MM-DD")
    args = ap.parse_args()
    if args.download:
        fetch(args.cache)
    prepare(args.cache,args.as_of)
