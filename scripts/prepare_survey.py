"""Rebuild aggregate dictionary evidence from local CDC XPT and codebooks.

Usage: python scripts/prepare_survey.py PATH_TO_FILES
Requires pandas and lxml only for rebuilding. Never exports participant rows.
"""
from pathlib import Path
import argparse
import json
import re

from lxml import html
import pandas as pd

ASSETS = Path(__file__).resolve().parents[1] / ".agents/skills/research-database-catalog/assets"


def summarize(directory, module, suffix, presence, wanted):
    name = module + "_" + suffix
    table = pd.read_sas(directory / (name + ".xpt"), format="xport")
    doc = html.fromstring((directory / (name + ".htm")).read_bytes())
    if not table.SEQN.is_unique or table.SEQN.isna().any():
        raise ValueError("Unexpected respondent key: " + name)
    codes = {}
    for field in doc.xpath('//h3[@class="vartitle"]'):
        code = field.get("id")
        if code not in table or code == "SEQN":
            continue
        freq = field.getparent().xpath("table/tbody/tr")
        if not freq:
            continue
        excluded, values = [], []
        enumerated = True
        valid = 0
        for row in freq:
            key, label, n = [" ".join(td.text_content().split()) for td in row.xpath("td")[:3]]
            if key == "." or "blank" in key.lower():
                continue
            if re.search(r"refused|don.t know|missing|unknown|cannot ascertain",label,re.I):
                excluded.append(key)
            else:
                valid += int(n.replace(",",""))
                if re.fullmatch(r"-?\d+",key):
                    values.append(key)
                else:
                    enumerated = False
        raw = table[code]
        nulls = [int(k) for k in excluded if k.isdigit()]
        usable = raw.notna() & ~raw.isin([b"", *nulls])
        count = int(usable.sum())
        if valid != count:
            raise ValueError(f"Check dictionary against source {name}.{code}: {valid} vs {count}")
        rule = {"valid":count, "numeric":raw.dtype.kind in "fiu"}
        if excluded:
            rule["missing"] = excluded
        if enumerated and 0 < len(values) <= 24:
            rule["values"] = values
        codes[code] = rule
        if code in wanted:
            if code in presence:
                raise ValueError("Ambiguous column "+code)
            presence[code] = pd.Series(usable.to_numpy(),index=table.SEQN)
    return {"table":name, "rows":len(table), "fields":codes}


def aggregate_presence(directory, suffix, presence):
    """Counts of *availability* patterns only. No identifiers or survey responses."""
    demo = pd.read_sas(directory / ("DEMO_"+suffix+".xpt"), format="xport").set_index("SEQN")
    keys = sorted(presence)
    if len(keys)>30:
        raise ValueError("Availability mask exceeds browser integer width")
    bits = pd.Series(0,index=demo.index,dtype="int64")
    for i,k in enumerate(keys):
        if not presence[k].index.isin(demo.index).all():
            raise ValueError("Unmatched SEQN")
        bits += presence[k].reindex(demo.index,fill_value=False).astype("int64") * (1 << i)
    groups = {}
    for minimum in (0,18,20,65):
        sample = bits if not minimum else bits[demo.RIDAGEYR>=minimum]
        groups[str(minimum)] = sorted([[int(k),int(n)] for k,n in sample.value_counts().items()])
    return {"codes":keys,"groups":groups}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory",type=Path)
    args = parser.parse_args()
    wanted = json.loads((ASSETS/"source_profiles.json").read_text(encoding="utf-8"))["terms"]
    cycles = []
    for first,last,suffix in [(2017,2018,"J"),(2021,2023,"L")]:
        modules = ["DEMO","BMX","BPQ","BPXO","DIQ","SMQ"]
        if suffix == "J":
            modules.append("BPX")
        masks = {}
        tables = [summarize(args.directory, m, suffix,masks,wanted) for m in modules]
        joint = aggregate_presence(args.directory,suffix,masks)
        cycles.append({"start":first,"end":last,"tables":tables,"joint":joint})
    out = ASSETS / "survey_fields.json"
    out.write_text(json.dumps(cycles,ensure_ascii=False,indent=2)+"\n",encoding="utf-8",newline="\n")
    print(sum(len(t["fields"]) for c in cycles for t in c["tables"]), "field counts")


if __name__ == "__main__":
    main()
