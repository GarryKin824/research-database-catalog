"""Aggregate dated field coverage, without bundling individual records.

Run with --ps ps.csv --composite pscomppars.csv --works Artworks.csv
--artists Artists.csv --date YYYY-MM-DD. NASA TAP /sync export for each table
uses the columns below, with WHERE default_flag=1 for ps only.
"""
import argparse
import csv
import datetime as dt
import json
import math
from collections import defaultdict
from pathlib import Path

DEST = Path(__file__).resolve().parents[1] / ".agents/skills/research-database-catalog/assets/sample_counts.json"
PLANET = ("pl_orbper", "st_mass", "sy_vmag", "sy_dist", "pl_rade", "pl_bmasse", "disc_facility", "pl_bmassprov")


def rows(path):
    with path.open(encoding="utf-8-sig", newline="") as fp:
        yield from csv.DictReader(fp)


def planets(path):
    # A point estimate for period must have flag zero. Other counts indicate
    # a populated column only, not a precise value or a complete case.
    total = defaultdict(lambda: [0] * (len(PLANET) + 2))
    seen = set()
    for r in rows(path):
        if not r["pl_name"] or r["pl_name"] in seen or r.get("default_flag", "1") != "1":
            raise ValueError("Expected a unique default row for each planet")
        seen.add(r["pl_name"])
        year = int(r["disc_year"])
        method = {"Transit": "T", "Radial Velocity": "R"}.get(r["discoverymethod"], "O")
        cells = total[year, method]
        cells[0] += 1
        for i, k in enumerate(PLANET, 1):
            value = r[k].strip()
            if value and k not in ("disc_facility", "pl_bmassprov") and not math.isfinite(float(value)):
                raise ValueError("Non-finite value in "+k)
            if k == "pl_orbper" and value:
                flag = r["pl_orbperlim"]
                if flag not in ("0", "-1", "1"):
                    raise ValueError("Unrecognised period limit")
                if flag != "0":
                    cells[-1] += 1
                    continue
                if float(value) <= 0:
                    raise ValueError("Non-positive period")
            cells[i] += bool(value)
    return [[year, method, *cells] for (year, method), cells in sorted(total.items())]


def art(works, artists):
    genders = {}
    for r in rows(artists):
        k = r["ConstituentID"].strip()
        if not k or k in genders:
            raise ValueError("Duplicate or absent artist ID")
        genders[k] = r["Gender"].strip()
    by_year = defaultdict(lambda: [0] * 6)
    seen = set()
    for r in rows(works):
        k = r["ObjectID"].strip()
        if not k or k in seen:
            raise ValueError("Duplicate or absent work ID")
        seen.add(k)
        year = int(r["DateAcquired"][:4] or 0)
        ids = {x.strip() for x in r["ConstituentID"].split(",") if x.strip()}
        values = [genders.get(x, "") for x in ids]
        cells = by_year[year]
        for i, present in enumerate([True, ids, r["Classification"], r["Department"],
                                     values and all(values), values and all(x in ("female", "male") for x in values)]):
            cells[i] += bool(present)
    return [[year, *cells] for year, cells in sorted(by_year.items())]


def market_files(root):
    """Read official CSV and XLSX files. Only publish counts and time bounds."""
    from openpyxl import load_workbook
    import zipfile

    out = {}

    def profile(name, values):
        years = defaultdict(lambda: [0, 0])
        earliest, latest = None, None
        for date, data in values:
            if date is None:
                continue
            iso = date.isoformat()[:10]
            earliest = min(iso, earliest or iso)
            latest = max(iso, latest or iso)
            cells = years[date.year]
            cells[0] += 1
            cells[1] += all(v is not None and str(v).strip() not in ("", ".", "NA", "-99.99", "-999")
                            for v in data)
        if not years:
            raise ValueError("No observations for "+name)
        out[name] = dict(first=earliest, last=latest, years=dict(years))

    for k, column in (("target", "DFEDTARU"), ("sp500", "SP500"), ("vixcls", "VIXCLS")):
        profile(k, ((dt.date.fromisoformat(r["observation_date"]), [r[column]])
                    for r in rows(root/(column+".csv"))))
    profile("vix", ((dt.datetime.strptime(r["DATE"], "%m/%d/%Y"), [r["CLOSE"]])
                    for r in rows(root/"vix-h.csv")))
    for filename, sheet, key, fields in [
        ("sf.xlsx", "FOMC (update 2023)", "sfmps", ["MPS", "MPS_ORTH"]),
        ("usmpd.xlsx", "Statements", "usmpd", ["date_time", "Unscheduled"]),
        ("usmpd.xlsx", "Statements", "usmpd_MP1", ["MP1"]),
    ]:
        wb = load_workbook(root/filename, read_only=True, data_only=True)
        table = iter(wb[sheet].values)
        header = next(table)
        profile(key, ((r[header.index("Date")], [r[header.index(x)] for x in fields]) for r in table))
        wb.close()
    with zipfile.ZipFile(root/"port.zip") as archive:
        body = archive.read(archive.namelist()[0]).decode("latin1").splitlines()
    section = next(i for i, line in enumerate(body) if "Value Weighted Returns -- Daily" in line)
    lines = body[section+2:]
    end = next(i for i, line in enumerate(lines) if not line.strip())
    profile("sic12", ((dt.datetime.strptime(r[0], "%Y%m%d"), r[1:]) for r in csv.reader(lines[:end])))
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    for name in ("ps", "composite", "works", "artists"):
        ap.add_argument("--"+name, type=Path, required=True)
    ap.add_argument("--date", required=True, type=dt.date.fromisoformat)
    ap.add_argument("--output", type=Path, default=DEST)
    ap.add_argument("--market", type=Path, help="Folder of FRED, Cboe, FRBSF and French snapshots")
    args = ap.parse_args()
    data = dict(date=args.date.isoformat(), columns=["rows", *PLANET, "limits"],
                ps=planets(args.ps), pscomppars=planets(args.composite),
                works=art(args.works, args.artists),
                worksColumns=["rows", "ConstituentID", "Classification", "Department", "Gender", "binary"])
    if args.market:
        data["markets"] = market_files(args.market)
    if not all(data[t] for t in ("ps", "pscomppars", "works")):
        raise ValueError("Empty source")
    args.output.write_text(json.dumps(data, separators=(",", ":"))+"\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
