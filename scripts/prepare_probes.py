"""Build field and joint counts from bounded public sample responses, never from user data.

Usage: python scripts/prepare_probes.py directory --date YYYY-MM-DD
Use --fetch to refresh the public responses in that directory. Requires no API key.
The static app and MCP read aggregates only. They never refresh in the background.
"""
import argparse
import calendar
from datetime import date
import json
from pathlib import Path
from urllib.request import urlopen
from xml.etree import ElementTree

ASSETS = Path(__file__).resolve().parents[1] / ".agents/skills/research-database-catalog/assets"
MET = [436535,436524,437133,45434,247008]
URLS = {
    "gbif.json":"https://api.gbif.org/v1/occurrence/search?country=NL&year=2022&hasCoordinate=true&limit=20",
    "cr.json":"https://api.crossref.org/works/10.1038/nature12373",
    "openalex.json":"https://api.openalex.org/works/https://doi.org/10.1038/nature12373",
    "noaa-daily.dly":"https://www.ncei.noaa.gov/pub/data/ghcn/daily/all/USW00094728.dly",
    "us-treasury.xml":"https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value_month=202409",
    **{f"met{i}.json":f"https://collectionapi.metmuseum.org/public/collection/v1/objects/{obj}" for i,obj in enumerate(MET,1)},
}


def nonempty(row,path):
    value=row
    for k in path.split("."):
        if not isinstance(value,dict):
            return False
        value=value.get(k)
    return value not in (None,"",[],{})


def weather(path):
    rows={(m,d):{} for m in range(1,13) for d in range(1,calendar.monthrange(2022,m)[1]+1)}
    for line in path.read_text(encoding="ascii").splitlines():
        if line[:15]!="USW000947282022":
            continue
        m,code=int(line[15:17]),line[17:21]
        for d in range(1,calendar.monthrange(2022,m)[1]+1):
            start=21+(d-1)*8
            v=int(line[start:start+5])
            if v!=-9999 and line[start+6]==" ":
                rows[m,d][code]=v
    return list(rows.values())


def make(directory,asof):
    def load(name):
        return json.loads((directory/name).read_text(encoding="utf-8-sig"))
    def stats(label,names,columns,rows):
        if not rows:
            raise ValueError("Empty sample")
        return dict(label=label,urls=[URLS[n] for n in names],rows=len(rows),date=asof,
                    counts={k:sum(nonempty(r,k) for r in rows) for k in columns.split()})
    tree=ElementTree.parse(directory/"us-treasury.xml")
    daily=[{"BC_10YEAR":x.findtext(".//{*}BC_10YEAR")} for x in tree.findall(".//{*}entry")]
    files=[f"met{i}.json" for i in range(1,len(MET)+1)]
    met=[load(x) for x in files]
    if [x["objectID"] for x in met]!=MET:
        raise ValueError("Unexpected object")
    return {
        "geo-gbif":stats("荷兰 2022 年有坐标的物种记录，前 20 条",["gbif.json"],
            "decimalLatitude decimalLongitude scientificName speciesKey eventDate coordinateUncertaintyInMeters occurrenceID basisOfRecord",
            load("gbif.json")["results"]),
        "tech-cr":stats("DOI 10.1038/nature12373",["cr.json"],
            "is-referenced-by-count reference-count title publisher published-online.date-parts published-print.date-parts",[load("cr.json")["message"]]),
        "tech-oa":stats("DOI 10.1038/nature12373",["openalex.json"],
            "cited_by_count open_access.is_oa publication_year primary_location.source.issn_l primary_topic.field.id authorships",[load("openalex.json")]),
        "geo-ghcn":stats("USW00094728 站 2022 年逐日记录，排除质量标记和缺测码",["noaa-daily.dly"],
            "TMAX TMIN PRCP SNOW SNWD AWND",weather(directory/"noaa-daily.dly")),
        "hum-met":stats("大都会艺术博物馆 5 件藏品",files,
            "objectID accessionNumber title artistDisplayName artistNationality medium department objectBeginDate objectEndDate",met),
        "us-treasury":stats("美国财政部 2024 年 9 月日表",["us-treasury.xml"],"BC_10YEAR",daily),
    }


if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("directory",type=Path)
    ap.add_argument("--fetch",action="store_true")
    ap.add_argument("--date",type=date.fromisoformat,required=True)
    args=ap.parse_args()
    if args.fetch:
        args.directory.mkdir(parents=True,exist_ok=True)
        for file,url in URLS.items():
            with urlopen(url,timeout=45) as response:
                body=response.read(16*1024*1024)
                if not body or response.read(1):
                    raise ValueError("Unexpected response size")
                (args.directory/file).write_bytes(body)
    data=make(args.directory,args.date.isoformat())
    (ASSETS/"public_probes.json").write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n",encoding="utf8",newline="\n")
    print({k:(v["rows"],v["counts"]) for k,v in data.items()})
