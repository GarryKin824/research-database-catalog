"""Build the single page, and optionally the offline browser extension."""
import argparse
import base64
import gzip
import json
from html import escape
from pathlib import Path
import sys

WEB=Path(__file__).resolve().parent
ROOT=WEB.parent
SRC=WEB/"src"
sys.path.insert(0,str(ROOT/".agents/skills/research-database-catalog/scripts"))
from atlas_data import dataset,read,ASSETS


def build(extension=None,site=None):
    db=dataset()
    blob=gzip.compress((ASSETS/"series.json").read_bytes(),compresslevel=7,mtime=0)
    observations=base64.b64encode(blob).decode()
    data=json.dumps(db,ensure_ascii=False,separators=(",",":")).replace("<",r"\u003c")
    html=read(SRC/"index.html").replace("@@STYLE@@",read(SRC/"style.css"))
    script="\n".join(read(SRC/(p+".js")) for p in ("icons","paths","engine","sourcing","local","guide","analytics","files","charts","tools","remember","effort","evidence","sample","phone","model","thread","research","plan","app"))
    if "</script" in script.lower():
        raise ValueError("Inline closing tag in JS")
    html=html.replace("@@DATA@@",data).replace("@@SCRIPTS@@",script)
    html=html.replace("@@LICENSE@@",escape(read(ROOT/"LICENSE"))).replace("@@CAMPUS@@",read(SRC/"campus.svg"))
    if site is not None:
        site.mkdir(parents=True,exist_ok=True)
        (site/"index.html").write_text(html.replace("@@SERIES@@",""),encoding="utf-8",newline="\n")
        (site/"series.bin").write_bytes(blob)
        print("Static index",(site/"index.html").stat().st_size,"Data",len(blob))
    html=html.replace("@@SERIES@@",observations)
    out=ROOT/"docs"/"index.html"
    out.parent.mkdir(exist_ok=True)
    out.write_text(html,encoding="utf-8",newline="\n")
    print("Sources",len(db["sources"]),"Bytes",out.stat().st_size)
    if extension is not None:
        extension.mkdir(parents=True,exist_ok=True)
        content,inline=html.rsplit("<script>",1)
        js,after=inline.split("</script>",1)
        (extension/"index.html").write_text(content+'<script src="app.js"></script>'+after,encoding="utf-8")
        (extension/"app.js").write_text(js+"\n"+read(WEB/"extension"/"receive.js"),encoding="utf-8")
        for icon in (WEB/"extension").glob("icon*.png"):
            (extension/icon.name).write_bytes(icon.read_bytes())
        for name in ("manifest.json","background.js","安装说明.txt"):
            (extension/name).write_text(read(WEB/"extension"/name),encoding="utf-8")


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--extension",type=Path)
    parser.add_argument("--site",type=Path)
    args=parser.parse_args()
    build(args.extension,args.site)
