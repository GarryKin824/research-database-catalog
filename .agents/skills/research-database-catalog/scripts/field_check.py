"""Read the same documented field definitions as the browser, without network I/O."""
import re
from functools import lru_cache
import unicodedata
from atlas_data import dataset, series
from discovery import parse_query


def match(pattern, text):
    return re.search(pattern, text, re.I) is not None


@lru_cache(maxsize=1)
def country_patterns():
    # Cache only public vocabulary. Never store research questions.
    world = series()["world"]
    patterns = []
    for code, name in world["names"].items():
        english = world["english"].get(code, "")
        for word in [name, english, code]:
            if not word or len(word) < 2:
                continue
            pattern = re.escape(word)
            if word.isascii():
                pattern = r"(?<![A-Za-z])"+pattern+r"(?![A-Za-z])"
            patterns.append((code,re.compile(pattern,re.I)))
    return tuple(patterns)


def country_codes(text):
    text = re.sub("全国|国内生产总值|world bank|worldcover|dynamic world", " ", text, flags=re.I)
    for name, full in (("日韩", "日本和韩国"), ("中美两国", "中国与美国"), ("中日两国", "中国与日本")):
        text = text.replace(name, full)
    matches = []
    for code,pattern in country_patterns():
        result=pattern.search(text)
        if result:
            matches.append((*result.span(), code))
    found = []
    for a,b,k in sorted(matches,key=lambda m:(m[0],-m[1])):
        if not any(i<=a and j>=b for i,j,_ in found):
            found.append((a,b,k))
    codes = list(dict.fromkeys(k for _,_,k in found))
    return [k for k in codes if k!="WLD" or len(codes)==1][:6]


def context(plan):
    spec = dataset()["fieldEvidence"]
    text = plan["question"]+" "+plan["unit"]
    full = text+" "+" ".join(x["measure"] for x in plan["variables"])
    countries = country_codes(plan["question"]) or country_codes(text)
    years = parse_query(plan["question"])
    if not any(years):
        years = parse_query(text)
    ctx = dict(text=text, scope=full, countries=countries, years=years,
                pisa=match(spec["groups"]["pisa"]["scope"],full),
                region=match(dataset()["research"]["regional"]+"|厦门|省级|地级市|区县|东京|城市层面",text),
                foreign=bool(countries and "CHN" not in countries) or
                    bool(match("海外|跨国|全球|日韩|欧盟",text) and not match("中国|我国|中美",text)))

    ctx["wdi"] = any(metric_check(v, ctx) for v in plan["variables"])
    return ctx


def allowed(sid, ctx):
    if ctx["foreign"] and sid in dataset()["fieldEvidence"]["chinaOnly"]:
        return False
    if sid=="rd-pisa" and (any(y and y!=2022 for y in ctx["years"]) or
                           match("高校|大学生|本科生|研究生|幼儿园",ctx["text"])):
        return False
    if sid=="student-study" and (ctx["pisa"] or any(c!="PRT" for c in ctx["countries"])):
        return False
    return not (sid=="ext-world-bank-wdi" and (ctx["region"] or ctx["pisa"]))


def metric_check(v, ctx):
    if ctx["region"] or ctx["pisa"] or not (ctx["countries"] or match("经济体|国家层面|世界银行|wdi|跨国",ctx["scope"])):
        return
    def norm(s):
        return re.sub(r"\s","",unicodedata.normalize("NFKC",s).lower())
    change = dataset()["fieldEvidence"]["limits"]["annualChange"]
    diff = match(change, v["name"])
    name = re.sub("(?:"+change+")$", "", norm(v["name"]))
    items = dataset()["measures"]
    named = [m for m in items if name in [norm(a) for a in [m["label"],m["id"],m["original"],*m["words"]]]]
    codes = [m for m in items if m["id"].lower() in v["measure"].lower()]
    if len(codes)>1 or len(named)>1 or (codes and named and codes!=named):
        return
    if not named and not (codes and norm(codes[0]["label"]) in name):
        return
    item=(codes or named)[0]
    code=item["id"]
    if code=="NY.GDP.PCAP.KD" and match("现价|当年价|current|PPP|购买力平价",v["name"]+v["measure"]):
        return
    result = dict(source="ext-world-bank-wdi",table="WDI",code=code,join="经济体 + 年份",
                  status="schema",note=item["label"]+"（"+item["unit"]+"）",
                  proof="https://data.worldbank.org/indicator/"+code)
    if diff:
        result.update(status="derived", transform="difference", note=result["note"]+"。本年值减上年值，不跨断档。")
    if ctx["countries"] and any(ctx["years"]):
        world=series()["world"]
        table=world["series"][code]["data"]
        a,b=ctx["years"]
        start,end=a or world["start"],b or world["end"]
        if start>end:
            return result
        complete=[]
        counts={}
        for k in ctx["countries"]:
            ys={year for year,value in enumerate(table.get(k,[]),world["start"])
                if start<=year<=end and value is not None}
            if diff:
                ys = {y for y in ys if y-1 in ys}
            counts[k]=len(ys)
            complete.append(ys)
        n=sum(counts.values())
        result.update(years=sorted(set.intersection(*complete)),period=[start,end],counts=counts,
                      status="gap" if not n else ("derived" if diff else "observed")
                      if n==len(counts)*(end-start+1-int(diff)) else "partial")
    return result


def count_market(proof, key, years):
    snap = dataset()["fieldEvidence"]["samples"]
    series = snap.get("markets", {}).get("usmpd_MP1" if proof["code"] == "MP1" else key)
    if not series:
        return
    first, last = int(series["first"][:4]), int(series["last"][:4])
    lo, hi = years[0] or first, years[1] or last
    counts = [v for y, v in series["years"].items() if lo <= int(y) <= hi]
    total, valid = [sum(r[k] for r in counts) for k in (0, 1)]
    clipped = lo < first or hi > last or key == "sp500" and lo == first
    proof.update(status="gap" if not valid else "partial" if clipped or valid < total
                 else "derived" if proof["status"] == "derived" else "observed",
                 counts=dict(rows=total, nonempty=valid), period=[lo, hi], as_of=snap["date"],
                 bounds=[series["first"], series["last"]])
    proof["note"] += "原表首尾记录为 "+series["first"]+" 至 "+series["last"]+"。未对齐其他来源。"
    if key == "sic12":
        proof["note"] += "统计市值加权日表 12 列均非缺失的日期。"


def count_planets(proof, ctx, text):
    snapshot = dataset()["fieldEvidence"]["samples"]
    comp = match("PSCompPars", text) or (not match(r"\bPS\b|默认解|default_flag", text)
                                          and match("PSCompPars", ctx["text"]))
    if comp:
        proof.update(table="NASA PSCompPars", join="pl_name，每颗行星一行")
    columns = [k for k in proof["code"].split(" + ") if k in snapshot["columns"]]
    start, end = ctx["years"]
    if not columns or not (start and end) or start > end:
        return
    methods = []
    if match(r"凌星|凌日|\bTransit\b", ctx["text"]):
        methods.append(("T", "凌星"))
    if match("径向速度|视向速度|Radial Velocity", ctx["text"]):
        methods.append(("R", "径向速度"))
    counts = {}
    incomplete = False
    any_value = False
    for method, name in methods or [(None, "全部方法")]:
        data = snapshot["pscomppars" if comp else "ps"]
        rows = [r for r in data if start <= r[0] <= end and (not method or r[1] == method)]
        keys = ["rows", *columns] + (["limits"] if "pl_orbper" in columns else [])
        out = counts[name] = {k: sum(r[2+snapshot["columns"].index(k)] for r in rows) for k in keys}
        incomplete |= not out["rows"] or any(out[k] < out["rows"] for k in columns)
        any_value |= any(out[k] for k in columns)
    incomplete |= end > int(snapshot["date"][:4])
    proof.update(counts=counts, period=[start, end], as_of=snapshot["date"],
                 status="gap" if not any_value else "partial" if incomplete else "observed")
    proof["note"] += "按发现年份逐列统计，周期仅计正的点值。未叠加其他筛选条件。"


def count_art(proof, ctx):
    start, end = ctx["years"]
    text = ctx["text"]
    if not (start and end) or start > end or (match("创作年|创作于", text) and "入藏" not in text):
        return
    snap = dataset()["fieldEvidence"]["samples"]
    records = [r for r in snap["works"] if r[0] and start <= r[0] <= end]
    code = proof["code"]
    if code == "Date":
        return
    key = next((s for s in ["Gender", "Classification", "Department", "ConstituentID"] if s in code), "rows")
    keys = ["rows", key] + (["binary"] if key == "Gender" else [])
    counts = {k: sum(r[1+snap["worksColumns"].index(k)] for r in records) for k in keys}
    if not counts[key]:
        proof["status"] = "gap"
    elif counts[key] < counts["rows"] or end > int(snap["date"][:4]):
        proof["status"] = "partial"
    elif proof["status"] != "derived":
        proof["status"] = "observed"
    proof.update(counts=counts, period=[start, end], as_of=snap["date"])
    proof["note"] += "按有入藏日期的作品计数。"
    if key == "Gender":
        proof["note"] += "Gender 统计全部作者都有记录的作品，binary 仅含 female 和 male 标签。"


def pick_field(group, key, name, measure):
    def explicit(f):
        return any(re.fullmatch(r"\w+", code) and match(r"(?<![A-Za-z0-9_])"+code+r"(?![A-Za-z0-9_])", measure)
                   for code in re.split(r" [·+] |–", f["code"]))
    fields = group["fields"]
    title = next((f for f in fields if match(f["match"], name)), None)
    field = title or next((f for f in fields if match(f["match"], measure) and explicit(f)), None)
    if not field or key not in ("pisa", "planet"):
        return field, bool(title)
    combined = [field]
    for f in fields:
        if f == field or not explicit(f):
            continue
        if key == "planet" and match(r"^(pl_|sy_|st_|disc_)", f["code"]) and f["code"] not in ("pl_name", "disc_year"):
            combined.append(f)
        if key == "pisa" and f["code"] in ("CNTSCHID", "CNTSTUID") and match("标识|匹配|编号|ID", name):
            combined.append(f)
    return dict(field, code=" + ".join(f["code"] for f in combined),
                note="".join(f["note"] for f in combined)), bool(title)


def verify(v, ctx):
    spec = dataset()["fieldEvidence"]
    name = v["name"]
    whole = name+" "+v["measure"]
    for rule in dataset()["routing"]["derived"]:
        if match(rule["title"],name) and match(rule.get("scope",""),ctx["text"]):
            return dict(status="derived",code=rule["code"],note=rule["note"])
    if ctx["pisa"] and match(spec["limits"]["pisa"], name):
        return dict(status="gap", note="学生表中未核到这个口径，不能用家庭背景指数替代。")
    matches = []
    for key, g in spec["groups"].items():
        if not match(g["scope"], ctx["scope"]+" "+whole):
            continue
        specific = match(g["scope"], whole)
        # A nearby expectations field must not disqualify an actual rate field.
        scope = whole if specific else ctx["scope"]
        if g.get("domain")=="market":
            scope = whole if key=="target" else whole+" "+ctx["text"]
        if g.get("avoid") and match(g["avoid"], scope):
            continue
        if g.get("domain") == "geo":
            if not specific and match(r"MYD11|MOD11A[12]|ST_B10|Sentinel.2|MOD13Q1|SR_B[45]", whole):
                continue
            if match("气温|室温|体感温度|水温", name):
                continue
        field, title = pick_field(g, key, name, v["measure"])
        if field:
            score = 4*title+2*specific+match(g["scope"], ctx["text"])
            matches.append((score, key, g, field))
    if not matches:
        if ctx.get("wdi") and match(spec["limits"]["calendar"], name):
            return dict(source="ext-world-bank-wdi", table="WDI", code="date", join="经济体 + 年份",
                        note="取年度记录中的年份，分段按研究设计生成。",
                        proof="https://datahelpdesk.worldbank.org/knowledgebase/articles/898599-indicator-api-queries",
                        status="derived" if match("段|分组", name) else "schema")
        return metric_check(v, ctx)
    _, key, g, f = max(matches, key=lambda r:r[0])
    result = dict(source=g["source"], table=g["table"], code=f["code"], join=g["join"], note=f["note"],
                  status="derived" if f.get("derive") else "schema")
    result["proof"] = spec["proof"].get(key) or next(s["url"] for s in dataset()["sources"] if s["id"] == g["source"])
    years = [y for y in ctx["years"] if y]
    if key == "pisa":
        codes = [spec["pisaAliases"].get(c, c) for c in ctx["countries"]]
        unknown = [c for c in codes if c not in spec["pisaCounts"]]
        if match("大学生|本科生|研究生|幼儿园|小学生", ctx["text"]):
            result.update(status="gap", note="PISA 2022 面向 15 岁在校生，样本不符。")
        elif any(y != 2022 for y in years):
            result.update(status="gap", note="此代码本只对应 2022 年，其他轮次要逐期核对。")
        elif unknown:
            result.update(status="gap", note="这期学生表未查到 "+"、".join(unknown)+"，需核对参与经济体。")
        elif f["code"] == "CNT" and codes:
            result["sample_counts"] = {k: spec["pisaCounts"][k] for k in codes}
            result["note"] += "学生表记录数，未剔除其他列缺失。"
    elif "start" in g and any(y < g["start"] or ("end" in g and y > g["end"]) for y in years):
        result.update(status="gap", note="影像时间范围不足。")
    elif key == "worldcover" and any(y not in [2020, 2021] for y in years):
        result.update(status="proxy", note="仅 2020、2021 两期可作基期代理，不能当作研究期实测。")
    elif key == "ghsl" and any(y < 1975 or y > 2030 or y % 5 for y in years):
        result["status"] = "proxy"
    elif key == "esri" and (match(spec["limits"]["geoSummer"], ctx["text"]+" "+v["measure"]) or "不透水" in name):
        result.update(status="proxy", note="只能作为全年建成区代理，无法反映季内变化。"+result["note"])
    elif g.get("domain") == "market":
        count_market(result, key, ctx["years"])
    elif key == "planet":
        count_planets(result, ctx, whole)
    elif key == "art":
        if "Gender" in f["code"]:
            result["table"] = "MoMA Artworks.csv + Artists.csv"
        count_art(result, ctx)
    return result
