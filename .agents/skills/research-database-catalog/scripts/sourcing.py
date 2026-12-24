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


def path_hits(text, context):
    text = norm(text)
    paths = [p for p in dataset()["routing"]["paths"]
             if eligible(p, text, context) and any(contains(text,norm(w)) for w in [p["label"], *p["words"]])]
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
    found.sort(key=lambda pair:-pair[0])
    return distinct([t for score,t in found if score>=found[0][0]-11])[:3]


def is_primary(v, topics):
    if v.get("mode")=="manual":
        return True
    if match(dataset()["routing"]["primary"],v["name"]+" "+v["measure"]):
        return True
    return v.get("mode")=="collect" and not topics


def schema(v, topics, context, years):
    """Only a reviewed data dictionary can promote a candidate to a known column."""
    text = norm(v["name"]+" "+v["measure"])
    title = norm(v["name"])
    ranked = []
    for f in dataset()["routing"]["schemas"]:
        rank = next((i for i,t in enumerate(topics) if t["id"] in f["topics"]), None)
        if rank is None or not eligible(f,text,context) or not match(f["match"],text):
            continue
        if any(y and not f.get("start",0)<=y<=f.get("end",9999) for y in years):
            continue
        # Prefer the target column over auxiliary columns in the measurement.
        code = norm(f["code"])
        priority = (0 if contains(title,code) else 1 if match(f["match"],title) else
                    2 if contains(text,code) else 3)
        ranked.append((priority,rank,f))
    if not ranked:
        return None
    f = min(ranked,key=lambda row:row[:2])[2]
    return {k:f[k] for k in ("source","table","code","note","join","proof") if k in f} | {
        "status":"proxy" if match(f.get("proxy"),text) else "schema","alternatives":True}


def score(v, topics, context, allowed):
    rules = dataset()["routing"]
    text = norm(v["name"]+" "+v["measure"])
    scores, why = {}, {}
    def add(sid, points, reason):
        if not allowed(sid):
            return
        guard = rules["sourceGuards"].get(sid,{})
        if not eligible(guard,text+" "+context,context):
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
