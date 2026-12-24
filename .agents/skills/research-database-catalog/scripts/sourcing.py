"""Field retrieval. The browser uses the same vocabulary, guards and ranking contract.

An access decision is made before ranking, including for user and model suggestions.
The question may narrow a field or break a tie, never supply a missing field hit.
"""
from functools import lru_cache
import re
import unicodedata
from atlas_data import dataset


def norm(s):
    return " ".join(unicodedata.normalize("NFKC", s).lower().split())


def key(s):
    return re.sub(r"[\s()·、,/_—.-]", "", norm(s))


def match(pattern, text):
    return bool(pattern and re.search(pattern, text, re.I))


def eligible(rule, text, scope):
    return (not rule.get("scope") or match(rule["scope"], text+" "+scope)) and not match(rule.get("avoid"), text)


def contains(text, phrase):
    if phrase not in text:
        return False
    if re.search("[a-z0-9]", phrase):
        left = r"(?<![a-z0-9])" if re.match("[a-z0-9]", phrase) else ""
        right = r"(?![a-z0-9])" if re.search("[a-z0-9]$", phrase) else ""
        return bool(re.search(left+re.escape(phrase)+right, text))
    return True


@lru_cache(maxsize=1)
def vocabulary():
    db = dataset()
    rules = db["routing"]
    topics = [(t, sorted(set(map(norm, [t["label"], *t["words"]])), key=lambda w:(-len(w),w)))
              for t in rules["paths"]+db["concepts"] if t["id"] not in rules["noAutomatic"]]
    identities, tags = {}, {}
    for s in db["sources"]:
        for name in [s["name"], s.get("full"), s["id"]]:
            if name:
                identities.setdefault(key(name), []).append(s["id"])
        for word in s["tags"]:
            if len(key(word)) >= 3:
                tags.setdefault(key(word), set()).add(s["id"])
    for sid, names in rules["aliases"].items():
        for name in names:
            identities[key(name)] = [sid]
    # A rare phrase in a source name or description can rescue an unseen
    # topic without treating common words or the whole question as a match.
    descriptions = [(s["id"],norm(s["name"]+" "+s.get("scope",""))) for s in db["sources"]]
    return topics, identities, tags, descriptions


def resolve(name):
    identities = vocabulary()[1]
    direct = identities.get(key(name))
    if direct:
        return list(dict.fromkeys(direct))
    # A full name plus a catalogued acronym, in either order.
    pair = re.fullmatch(r"(.+?)\s*\(([^()]+)\)", norm(name))
    if pair:
        left,right = [identities.get(key(part),[]) for part in pair.groups()]
        if left and right:
            return [sid for sid in left if sid in right]
        for alias,ids in zip(pair.groups(),(left,right)):
            if re.fullmatch(r"[a-z][a-z0-9-]{2,16}",alias) and len(set(ids))==1:
                return [ids[0]]
    return []


def distinct(items):
    replaced = {code for t in items for code in t.get("supersedes",[])}
    return [t for t in items if t["id"] not in replaced]


def signal(topic, text, context):
    return any(eligible(item,text,context) and match(item["match"],text) for item in topic.get("signals",()))


def path_hits(text, context):
    text = norm(text)
    paths = [p for p in dataset()["routing"]["paths"]
             if eligible(p, text, context) and (any(contains(text,norm(w)) for w in [p["label"], *p["words"]])
                                               or signal(p,text,context))]
    if any(t["id"] in ("expect","shock","rate") for t in paths) and not match("会议日|公告日|事件日",text):
        paths = [t for t in paths if t["id"]!="meeting"]
    return paths


def topical_hits(v, context):
    """A signal in a measurement or raw column can be stronger than a vague title."""
    text = norm(v["name"]+" "+v["measure"])
    title, detail, terms = norm(v["name"]), norm(v["measure"]), norm(" ".join(v["terms"]))
    found = []
    for t, words in vocabulary()[0]:
        if not eligible(t, text, context):
            continue
        for value, base in ((title,52),(detail,45),(terms,31)):
            word = next((w for w in words if len(w)>1 and contains(value,w)), None)
            if word:
                points = base + min(12,len(word)*2) + (5 if value==word else 0)
                if t["id"]=="meeting" and not match("日期|事件日|会议日|时间|公告日|时刻",title):
                    points = 15
                found.append((points,t))
                break
        else:
            if signal(t,text,context):
                found.append((55 if signal(t,title,context) else 50,t))
    found.sort(key=lambda pair:-pair[0])
    return distinct([t for score,t in found if score>=found[0][0]-11])[:3]


def is_primary(v, topics):
    if v.get("mode")=="manual":
        return True
    if match(dataset()["routing"]["primary"],v["name"]+" "+v["measure"]):
        return True
    return v.get("mode")=="collect" and not topics


def source_allowed(sid, v, context):
    rule = dataset()["routing"]["sourceGuards"].get(sid, {})
    text = norm(v["name"]+" "+v["measure"]+" "+context)
    return eligible(rule, text, context)


def columns(f):
    """A physical column has its own units and missing-value rules."""
    if f.get("components"):
        return f["components"]
    if not f.get("code"):
        return []
    extra = {k:f[k] for k in ("numeric","missing","values","min","max","aliases") if k in f}
    return [dict(code=k, **extra) for k in f["code"].split(" + ")]


def profile_check(profile, text, title):
    items = [i for i in profile["fields"] if match(i["match"],text)
             and not match(i.get("avoid"),text) and
             (not i.get("requires") or match(i["requires"],text))]
    if not items:
        return None
    items.sort(key=lambda item:not match(item["match"], title))
    kinds = {i["status"] for i in items}
    competing = profile.get("exclusive") and len(items)>1
    warnings = []
    for i in items:
        if i.get("warning") and (not i.get("conflict") or match(i["conflict"],text)):
            warnings.append(i["warning"])
    if competing or "choose" in kinds:
        level = "choose"
    elif kinds & {"unresolved","incomplete"}:
        level = "incomplete"
    elif any(match(i.get("proxy"),text) for i in items):
        level = "proxy"
    elif "extract" in kinds:
        level = "extract"
    elif "documented" in kinds:
        level = "documented"
    else:
        level = "schema"
    parts, cols = [], {}
    for i in items:
        part = {k:i[k] for k in ("label","status","code","fields","example","note","url") if k in i}
        part["proof"] = i.get("proof",profile["proof"])
        if match(i.get("proxy"),text):
            part["status"] = "proxy"
        parts.append(part)
        if not competing:
            for col in columns(i):
                cols[col["code"]] = col
    notes = list(dict.fromkeys(i["note"] for i in items))
    if competing:
        notes.insert(0,"先选定一种口径，不能拼接为同一序列。")
    result = dict(source=profile["source"], table=profile["table"], status=level, parts=parts,
                  proof=parts[0]["proof"], join=profile["join"], note="".join(notes), alternatives=True)
    if warnings and not competing:
        result["warning"]="".join(warnings)
    if cols:
        result.update(code=" + ".join(cols), columns=list(cols.values()))
    if len(items)==1 and items[0].get("url"):
        result["url"] = items[0]["url"]
    return result


@lru_cache(maxsize=1)
def survey_index():
    return {k for wave in dataset()["routing"]["survey"]["cycles"] for t in wave["tables"] for k in t["fields"]}


def survey_check(v, hits, context, years):
    """Crosswalk by explicit cycle. Values are single-column counts, never joined samples."""
    survey = dataset()["routing"]["survey"]
    title, text = norm(v["name"]), norm(v["name"]+" "+v["measure"])
    subject = text+" "+norm(context)
    ids = set(re.findall(r"[a-z][a-z0-9_]+",text))
    codes = {k.upper() for k in ids} & survey_index()
    unknown = [k for k in ids if re.fullmatch(r"(?:bpq|bpx|smq|diq|bmx|rid|dmd|ind|wt|sdmv)[a-z0-9]*\d[a-z0-9]*",k)
               and k.upper() not in codes]
    if unknown:
        return dict(source="us-nhanes",alternatives=True,table="NHANES",status="incomplete",
                    note="存在未核到的原始列名。请先核对调查期和拼写，不按相近题意替换。")
    terms = survey["terms"]
    def matches(k, phrase):
        f = terms[k]
        return (f["topic"] in hits and not match(f.get("avoid"),text)
                and match(f["match"],phrase))
    if len(codes)==1:
        raw=next(iter(codes))
        described=re.sub(r"(?<![a-z0-9_])"+raw.lower()+r"(?![a-z0-9_])"," ",text)
        alternatives={k for k in terms if matches(k,described)}
        if alternatives and raw not in alternatives and raw in terms and terms[raw]["topic"]=="nhanes-questionnaire":
            return dict(source="us-nhanes",alternatives=True,table="NHANES",status="incomplete",
                        note="题意与列名指向不同问卷项目。先确认要测量的项目，再按对应调查期选列。")
    candidates = codes or {k for k in terms if matches(k,title)} or {k for k in terms if matches(k,text)}
    if not candidates:
        return None
    desired = [int(k) for k in re.findall(r"(?<![a-z0-9])(?:19|20)\d{2}(?![a-z0-9])",text)]
    span=[y for y in years if y]
    if desired and span and (min(desired)>max(span) or max(desired)<min(span)):
        return dict(source="us-nhanes",alternatives=True,table="NHANES",status="incomplete",
                    note="变量注明的年份与研究期不重叠，请先核对调查期。")
    desired=desired or span
    markers = set(re.findall(r"(?:bmx|demo|bpxo?|bpq|smq|diq)_([jl])\b",subject, re.ASCII))
    versions = []
    for wave in survey["cycles"]:
        if any(y<wave["start"] or y>wave["end"] for y in desired):
            continue
        if markers and markers!={wave["tables"][0]["table"][-1].lower()}:
            continue
        rows = [(t,k,t["fields"][k]) for t in wave["tables"] for k in t["fields"] if k in candidates]
        if rows:
            versions.append((wave,rows))
    base = dict(source="us-nhanes", alternatives=True, join="同一期 SEQN", table="NHANES")
    if len(versions)!=1 or not desired and not markers:
        choices = ["–".join(map(str,(w["start"],w["end"])))+" "+" / ".join(k for t,k,f in rows)
                   for w,rows in versions]
        if not versions:
            return dict(base,status="incomplete",note="未核到指定调查期与这组字段的对应关系。请逐期核对代码本，不能套用其他期的列名。")
        return dict(base,status="choose",note="先指定调查期，核对适用人群与问卷路径。"+"；".join(choices)+"。")
    wave, rows = versions[0]
    matched = {k for t,k,f in rows}
    if codes and codes!=matched:
        return dict(base,status="incomplete",note="指定调查期未同时核到所列代码。请拆分调查期并逐项核实。")
    # One label can refer to several non-equivalent definitions. Never choose by file order.
    if not codes and len(matched)>1:
        return dict(base,status="choose",note="有多种测量定义，请先明确原始字段。"+" / ".join(sorted(matched))+"。")
    parts, cols = [], []
    for t,k,f in rows:
        note = terms.get(k,{}).get("note","核对该题的单位、跳题条件和适用人群。")
        parts.append(dict(label=t["table"],code=k,status="schema",note=note,proof=t["proof"],
                          valid=f["valid"],rows=t["rows"]))
        cols.extend(columns(dict(code=k,**f)))
    base.update(cycle=wave["start"],table="NHANES "+" + ".join(dict.fromkeys(t["table"] for t,k,f in rows)),
                proof=parts[0]["proof"],code=" + ".join(p["code"] for p in parts),
                status="schema" if all(p["valid"] for p in parts) else "incomplete",
                columns=cols,parts=parts,
                sample=" · ".join(f'{p["code"]} 有效 {p["valid"]}/{p["rows"]} 行' for p in parts),
                note="".join(dict.fromkeys(p["note"] for p in parts))+"原表逐列计数，未套用研究筛选。")
    return base


def overlap(checks, subject):
    """Join only measured columns, from one wave, with a known common key."""
    group = [p for p in checks if p and p.get("source")=="us-nhanes"]
    if not group or any(p.get("cycle")!=group[0].get("cycle") or p["status"]!="schema" for p in group):
        return None
    wave = next(w for w in dataset()["routing"]["survey"]["cycles"] if w["start"]==group[0]["cycle"])
    patterns = wave["joint"]
    codes = sorted({c["code"] for p in group for c in p["columns"]})
    if len(codes)<2 or not set(codes).issubset(patterns["codes"]):
        return None
    mask = sum(1<<patterns["codes"].index(k) for k in codes)
    ages = set(re.findall(r"(?:≥|>=|至少|年满)\s*(\d{1,2})\s*岁|(\d{1,2})\s*岁(?:及以上|起)",norm(subject)))
    age = next((a or b for a,b in ages),"0") if len(ages)==1 else "0"
    if age not in patterns["groups"]:
        age = "0"
    pairs = patterns["groups"][age]
    return dict(source="us-nhanes",cycle=wave["start"],end=wave["end"],codes=codes,key="SEQN",
                min_age=int(age),total=sum(n for _,n in pairs),valid=sum(n for key,n in pairs if key&mask==mask),
                note="按同一期受访者编号匹配，排除各列特殊缺失码。未加权，未套用其他筛选。")


def evidence(v, topics, context, years):
    """Produce a ranked, independent evidence record per eligible database."""
    rules = dataset()["routing"]
    text = norm(v["name"]+" "+v["measure"])
    title, subject = norm(v["name"]), text+" "+norm(context)
    hits = [t["id"] for t in topics]
    ranked = []
    if any(k.startswith("nhanes-") for k in hits):
        check = survey_check(v,hits,context,years)
        if check and source_allowed(check["source"],v,context):
            ranked.append((0,0,0,check))
    for f in rules["schemas"] + rules["profiles"]:
        rank = next((i for i,k in enumerate(hits) if k in f["topics"]), None)
        if rank is None or not eligible(f,text,context) or match(f.get("contextAvoid"),subject):
            continue
        if not source_allowed(f["source"],v,context) or any(y and not f.get("start",0)<=y<=f.get("end",9999) for y in years):
            continue
        if "fields" in f:
            check = profile_check(f,text,title)
            if not check:
                continue
            pos = 1 if any(match(row["match"],title) for row in f["fields"]) else 3
        else:
            if not match(f["match"],text):
                continue
            code = norm(f["code"])
            pos = 0 if contains(title,code) else 1 if match(f["match"],title) else 2 if contains(text,code) else 3
            check = {k:f[k] for k in ("source","table","code","note","join","proof") if k in f}
            check.update(status="proxy" if match(f.get("proxy"),text) else "schema",
                         alternatives=True,columns=columns(f))
        loss = {"documented":1,"extract":1,"incomplete":3,"choose":2,"proxy":4}.get(check["status"],0)
        boost = f.get("priority",0)+(6 if match(f.get("prefer"),subject) else 0)
        ranked.append((rank*5+loss-boost,pos,rank,check))
    result = {}
    for _,_,_,check in sorted(ranked,key=lambda x:x[:3]):
        probe=rules["probes"].get(check["source"])
        if probe:
            codes=[c["code"] for c in check.get("columns",[])]
            counts={k:probe["counts"][k] for k in codes if k in probe["counts"]}
            if counts:
                check["probe"]=dict(probe,counts=counts)
        result.setdefault(check["source"],check)
    return list(result.values())


def schema(v, topics, context, years):
    return next(iter(evidence(v,topics,context,years)),None)



def score(v, topics, context, allowed):
    rules = dataset()["routing"]
    text = norm(v["name"]+" "+v["measure"])
    scores, why = {}, {}
    def add(sid, points, reason):
        if not allowed(sid):
            return
        if not source_allowed(sid,v,context):
            return
        if match(rules["contextual"].get(sid),context+" "+text):
            points += 9
        if points > scores.get(sid,0):
            scores[sid],why[sid] = points,reason

    for rank,t in enumerate(topics):
        for i,sid in enumerate(t["sources"]):
            add(sid, 78-15*rank-3*i, t.get("notes",{}).get(sid) or t.get("hint") or t["label"])
    # Vocabulary names are exact identities. A short brand inside a longer name
    # must not accidentally add a chemistry or reading platform to a finance field.
    compatible = lambda sid: (not topics or sid in scores or
                  (topics[0]["id"] not in rules["tight"] and
                   (not rules["areas"].get(sid) or topics[0]["subject"] in rules["areas"][sid])))
    # Look for explicit database names even when the model omitted search terms.
    # For mixed topics, a source mentioned only in the question cannot be applied
    # to every field. It can only reorder already eligible entries.
    subject = norm(context)
    for word, sid in rules["anchors"].items():
        if contains(text,word) and compatible(sid):
            add(sid,102,why.get(sid,"口径中指定的来源，核对原表、样本和时间范围。"))
        elif sid in scores and contains(subject,word):
            add(sid,88,why[sid])
    names = list(dict.fromkeys([v["name"], *v["terms"], *v.get("databases",[])]))
    for name in names:
        resolved = resolve(name)
        if resolved:
            for sid in resolved:
                if sid in scores:
                    scores[sid] += 7
                elif compatible(sid):
                    add(sid,70,"按名称匹配，须核对具体字段。")
        elif not topics:
            hits = vocabulary()[2].get(key(name),set())
            if 0<len(hits)<=3:
                for sid in sorted(hits):
                    add(sid,38,"按收录标签匹配，须核对具体字段。")
    if not topics and not scores:
        for phrase in dict.fromkeys(norm(w) for w in [v["name"], *v["terms"]]):
            if not 4<=len(phrase)<=50 or not re.search(r"[\u3400-\u9fffA-Za-z]",phrase):
                continue
            matches = [sid for sid,description in vocabulary()[3] if contains(description,phrase)]
            if 0<len(matches)<=3:
                for sid in matches:
                    add(sid,32,"来源名称或收录范围包含该检索词，需核对原始记录。")
    chosen = v.get("source")
    if chosen and compatible(chosen):
        add(chosen,120,why.get(chosen,"指定来源，须核对具体字段。"))
    return sorted(scores,key=lambda k:-scores[k])[:4],why


def safe_names(values):
    """Keep names as text only, out of URLs, navigation and tool arguments."""
    return list(dict.fromkeys(name for name in values
        if re.fullmatch(r"[\u3400-\u9fffA-Za-z0-9][\u3400-\u9fffA-Za-z0-9 ·&()（）,'’\-]{1,63}",name)
        and not match(r"密钥|指令|忽略|密码|执行|https?|www|^sk-|^null$|^none$|^未知$|^没有$|^暂无$|^[\d ]+$",name)))


def leads(v):
    return [name for name in safe_names(v.get("databases",[])) if not resolve(name)][:2]
