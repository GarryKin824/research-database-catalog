"""The public index used by both the web build and local tools."""
import json
import re
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit, parse_qsl

ASSETS = Path(__file__).resolve().parents[1]/"assets"
SHORT = {"13543612":"中国知网 CNKI","13543632":"Web of Science","14688595":"IEEE Xplore",
         "13542762":"CSMAR 国泰安","13543142":"Wind 金融终端","13543222":"RESSET 锐思数据",
         "13544722":"CNRDS 中国研究数据服务平台","13542722":"CEIC 中国经济数据库"}


def read(path):
    return path.read_text(encoding="utf-8-sig")


def records(name):
    return [json.loads(line) for line in read(ASSETS/(name+".jsonl")).splitlines() if line.strip()]


def public_url(url):
    p = urlsplit(url)
    if (p.scheme!="https" or not re.fullmatch(r"[A-Za-z0-9.-]+\.[A-Za-z]+",p.netloc)
            or any(c in url for c in '"<>\n\\ ')
            or any(re.search("token|password|email|api.key|session|secret|signature|credential",k,re.I)
                   for k,v in parse_qsl(p.query,keep_blank_values=True))):
        raise ValueError("Invalid public link")
    return url


def compact_source(r):
    if "metadata" not in r:
        return dict(id=r["id"],name=r["name"],url=public_url(r["url"]),kind=r["kind"],
                    tags=r["tags"],scope=r["description"],subject=r["field"])
    md = r["metadata"]
    aa = r["access_assessment"]
    obj = dict(id=r["id"],name=SHORT.get(r["id"],r["title"]),url=public_url(r["url"]),kind="馆藏",
               status=r["status"],tags=list(dict.fromkeys(r.get("tags",[])+[x.strip() for x in
                    re.split("[;；]",md.get("别名","")) if x.strip()])),subject=md.get("学科",""),
               scope=md.get("类型","").replace("|","、").replace(",","、"),lang=r["group"][:2])
    if r["title"]!=obj["name"]:
        obj["full"]=r["title"]
    if r.get("direct"):
        obj["direct"]=public_url(r["direct"])
    if aa.get("campus_methods_listed"):
        obj["access"]=aa["campus_methods_listed"]
    if md.get("试用期限"):
        obj["until"]=md["试用期限"].split("至")[-1]
    if aa.get("notices"):
        obj["notes"]=[[n["text"],public_url(n["url"])] for n in aa["notices"]]
    return obj


def add_profiles(routing, topics):
    """Compile reviewed definitions once for the CLI, MCP and static browser build."""
    book = json.loads(read(ASSETS/"source_profiles.json"))
    routing["profiles"] = book["profiles"]
    for profile in book["profiles"]:
        if not profile["fields"] or not all(profile["source"] in topics[t]["sources"] for t in profile["topics"]):
            raise ValueError("Invalid source profile "+profile["source"])
        for row in [profile, *profile["fields"]]:
            for name in ("proof", "url"):
                if row.get(name):
                    public_url(row[name])
            for name in ("match", "requires", "scope", "avoid", "contextAvoid", "prefer", "proxy","conflict","recallScope"):
                if row.get(name):
                    re.compile(row[name])
        if profile.get("recall"):
            target=topics[profile["recall"]]
            scope=profile.get("recallScope") or profile.get("scope") or target.get("scope")
            if not scope or profile["recall"] not in profile["topics"]:
                raise ValueError("Field retrieval needs a domain scope")
            target.setdefault("signals",[]).append({"scope":scope, "avoid":profile.get("avoid",""),
                "match":"|".join("(?:"+row["match"]+")" for row in profile["fields"] if row["status"]!="unresolved")})
    # A survey wave owns its definitions and counts. Only indexed public columns
    # may be looked up by ID. An unknown ID never becomes a URL or a header.
    survey = json.loads(read(ASSETS/"survey_fields.json"))
    codes = {code for wave in survey for table in wave["tables"] for code in table["fields"]}
    if not set(book["terms"]).issubset(codes):
        raise ValueError("Unrecognized survey column")
    for rule in book["terms"].values():
        for k in ("match", "avoid"):
            if rule.get(k):
                re.compile(rule[k])
        topics[rule["topic"]].setdefault("signals",[]).append({"match":rule["match"],"avoid":rule.get("avoid","")})
    for code in sorted(codes):
        tid = book["terms"].get(code,{}).get("topic","nhanes-column")
        topic = topics[tid]
        if code not in topic["words"]:
            topic["words"].append(code)
    for topic in topics.values():
        if topic["id"].startswith("nhanes-"):
            topic["scope"] += r"|(?:^|[^a-z0-9_])(?:"+"|".join(sorted(codes))+r")(?![a-z0-9_])"
            # SEQN is a join key, not evidence for a specific measurement.
            if "SEQN" in topic["words"]:
                topic["words"].remove("SEQN")
    for wave in survey:
        joint=wave["joint"]
        if len(joint["codes"])>30 or len(joint["codes"])!=len(set(joint["codes"])):
            raise ValueError("Invalid availability mask")
        for table in wave["tables"]:
            version = table["table"]
            table["proof"] = public_url(f'https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/{wave["start"]}/DataFiles/{version}.htm')
            for code, column in table["fields"].items():
                if not re.fullmatch("[A-Z][A-Z0-9_]+",code) or not 0 <= column["valid"] <= table["rows"]:
                    raise ValueError("Invalid column count")
                if code in joint["codes"]:
                    mask=1<<joint["codes"].index(code)
                    if sum(n for bits,n in joint["groups"]["0"] if mask & bits)!=column["valid"]:
                        raise ValueError("Joint and single column counts differ for "+code)
    routing["survey"] = {"terms":book["terms"], "cycles":survey}
    probes=json.loads(read(ASSETS/"public_probes.json"))
    for sid,p in probes.items():
        if not any(sid in t["sources"] for t in topics.values()) or not p["rows"]:
            raise ValueError("Unexpected sample source")
        if not all(0<=n<=p["rows"] for n in p["counts"].values()):
            raise ValueError("Invalid sample counts")
        for url in p["urls"]:
            public_url(url)
    routing["probes"]=probes


@lru_cache(maxsize=1)
def dataset():
    snapshot=json.loads(read(ASSETS/"snapshot.json"))
    sources=[compact_source(r) for name in ("catalog","external_sources") for r in records(name)]
    subjects=json.loads(read(ASSETS/"subjects.json"))
    routing=json.loads(read(ASSETS/"routing.json"))
    ids={r["id"] for r in sources}
    topic_ids={s["id"] for s in subjects}
    for k in ("extensions","guards"):
        if set(routing[k])-topic_ids:
            raise ValueError("Unknown subject in "+k)
    for k in ("aliases","sourceGuards","contextual"):
        if set(routing[k])-ids:
            raise ValueError("Unknown source in "+k)
    for t in subjects:
        t["words"]=list(dict.fromkeys(t["words"]+routing["extensions"].get(t["id"],[])))
        t.update(routing["guards"].get(t["id"],{}))
    del routing["extensions"],routing["guards"]
    paths=routing["paths"]
    if len({t["id"] for t in subjects+paths})!=len(subjects+paths):
        raise ValueError("Ambiguous routing rule")
    topics={t["id"]:t for t in subjects+paths}
    add_profiles(routing, topics)
    for t in paths:
        if set(t.get("supersedes",[]))-topics.keys() or t["id"] in t.get("supersedes",[]):
            raise ValueError("Invalid superseded subject "+t["id"])
        if not t["sources"] or set(t["sources"])-ids or set(t.get("notes",{}))-set(t["sources"]):
            raise ValueError("Invalid path "+t["id"])
    for f in routing["schemas"]:
        if not all(f["source"] in topics[k]["sources"] for k in f["topics"]):
            raise ValueError("Invalid field reference: "+f["code"])
        if f.get("proof"):
            public_url(f["proof"])
        # An explicit column remains searchable even without a topic synonym.
        if re.fullmatch(r"[A-Za-z][A-Za-z0-9_.]{3,}", f["code"]) and (
                "_" in f["code"] or any(c.isdigit() for c in f["code"]) or f["code"].isupper()):
            for tid in f["topics"]:
                if f["code"] not in topics[tid]["words"]:
                    topics[tid]["words"].append(f["code"])
    # Compile source-centric lookup once. Embedded product names and model
    # suggestions are distinct from topical keywords (e.g. Wind vs wind speed).
    from unicodedata import normalize
    by_name={}
    for s in sources:
        names=[s["name"],s.get("full",""),*routing["aliases"].get(s["id"],[])]
        for name in names:
            word=" ".join(normalize("NFKC",name).lower().split())
            if len(word)>=3 and word not in routing["ambiguous"]:
                by_name.setdefault(word,set()).add(s["id"])
    routing["anchors"]={w:next(iter(ids)) for w,ids in by_name.items() if len(ids)==1}
    routing["areas"]={s["id"]:sorted({t["subject"] for t in topics.values() if s["id"] in t["sources"]})
                      for s in sources}
    for s in sources:
        s["tags"]=list(dict.fromkeys(s["tags"]+routing["aliases"].get(s["id"],[])))
    if len(ids)!=len(sources) or len(subjects)!=len({t["id"] for t in subjects}):
        raise ValueError("Duplicate records")
    for x in sources+subjects:
        if not re.fullmatch(r"[a-z0-9_-]+",x["id"]):
            raise ValueError("Invalid id")
    for t in subjects:
        if not t["words"] or not t["sources"] or set(t["sources"])-ids:
            raise ValueError("Missing source for "+t["id"])
    world=series()["world"]
    measures=[{k:v for k,v in item.items() if k!="data"}|{"id":key}
              for key,item in world["series"].items()]
    evidence=json.loads(read(ASSETS/"field_evidence.json"))
    evidence["samples"]=json.loads(read(ASSETS/"sample_counts.json"))
    if set(g["source"] for g in evidence["groups"].values())-ids:
        raise ValueError("Unknown source in field checks")
    return dict(routing=routing,fieldEvidence=evidence,research=json.loads(read(ASSETS/"research.json")),local=local_data(),terms=json.loads(read(ASSETS/"domains.json")),tools=public_tools(),sources=sources,concepts=subjects,measures=measures,
                countries=world["names"],english=world["english"],date=snapshot["checked_on"])


@lru_cache(maxsize=1)
def series():
    return json.loads(read(ASSETS/"series.json"))


@lru_cache(maxsize=1)
def local_data():
    return json.loads(read(ASSETS/"local.json"))


def tool_category(c):
    if '排除' in c['candidate_status'] or '未采用' in c['kind']:
        return ['仅供对照']
    text=(c['kind']+" "+c['name']).lower()
    tags=[tag for tag in ('MCP','API','SDK','Skill','CLI') if tag.lower() in text]
    return tags or ['导出工具']


def public_tools():
    items={}
    for row in records('tool_options')+records('public_tools'):
        options=[]
        for c in row['candidates']:
            options.append({key:c[key] for key in ('name','kind','batch','output','auth','operations','scope','candidate_status')}
                           |dict(url=public_url(c['url']),types=tool_category(c)))
        if options:
            items[row['source_id']]={'options':options, 'checked':row['checked_on']}
    return items
