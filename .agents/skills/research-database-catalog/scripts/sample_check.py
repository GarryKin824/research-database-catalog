"""Verify a user-supplied sample locally. Return counts only, never cell values."""
import csv
import io
import math
import re
import unicodedata


def read_table(path):
    if path.suffix.lower() not in (".csv",".tsv") or path.stat().st_size>8*1024*1024:
        raise ValueError("请选择 8 MB 以内的 CSV 或 TSV。")
    raw=path.read_bytes()
    try:
        text=raw.decode("utf-8-sig")
    except UnicodeError:
        try:
            text=raw.decode("gb18030")
        except UnicodeError:
            raise ValueError("请将样本另存为 UTF-8 文本。") from None
    if "\0" in text or not text.strip():
        raise ValueError("请选择非空的 CSV 或 TSV。")
    head=text.splitlines()[0]
    delim=next((ch for ch in ("\t",",","，",";") if ch in head),"\t")
    try:
        records=csv.reader(io.StringIO(text,newline=""),delimiter=delim,strict=True)
        names=next(records)
        rows=[]
        for row in records:
            if not row:
                continue
            if len(rows)>=100000 or (len(rows)+1)*len(names)>1800000:
                raise ValueError("样本超过十万行或 180 万个单元格。")
            rows.append(row)
    except (csv.Error,StopIteration):
        raise ValueError("请检查样本分隔符和引号。") from None
    return dict(columns=names,rows=rows)


def headers(proof):
    if not proof.get("source") or not proof.get("code") or proof["status"] in ("gap","choose"):
        return []
    if proof.get("columns"):
        return proof["columns"]
    out=[]
    text=re.sub(r" = \d+$","",proof["code"].removeprefix("Artists.csv · "))
    for code in text.split(" + "):
        pv=re.fullmatch(r"PV1(MATH|READ|SCIE)–PV10\1",code)
        if pv:
            out.extend(dict(code=f"PV{i}{pv[1]}") for i in range(1,11))
        elif code=="W_FSTURWT1–80":
            out.extend(dict(code="W_FSTURWT"+str(i)) for i in range(1,81))
        elif re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_.]*",code):
            out.append(dict(code=code))
    return out


def key(value):
    return unicodedata.normalize("NFKC",value).strip().lower()


def find_header(names,field):
    # Reject collisions after case or width folding instead of guessing a column.
    canonical=key(field["code"])
    idx=[i for i,h in enumerate(names) if h==canonical]
    if not idx:
        aliases={key(h) for h in field.get("aliases",[])}
        idx=[i for i,h in enumerate(names) if h in aliases]
    return idx[0] if len(idx)==1 else None


def cell(value,field):
    v=value.strip()
    if not v or v.lower() in {"na","n/a","null","nan","<na>","--","—","."}:
        return "empty"
    if field.get("numeric"):
        if not re.fullmatch(r"[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?",v):
            return "invalid"
        number=float(v)
        if not math.isfinite(number):
            return "invalid"
        if number.is_integer() and abs(number)<1e16:
            v=str(int(number))
    if v in field.get("missing",()):
        return "sentinel"
    if field.get("values") and v not in field["values"]:
        return "invalid"
    if field.get("numeric") and ("min" in field and number<field["min"] or "max" in field and number>field["max"]):
        return "invalid"
    return "valid"


def summarize(routes,sample):
    names=list(map(key,sample["columns"]))
    if not names or len(names)>300 or not all(names) or len(names)!=len(set(names)):
        raise ValueError("请选择不超过 300 列的样本，列名不能为空或重复。")
    rows=sample.get("rows",[])
    if any(len(row)!=len(names) for row in rows):
        raise ValueError("部分行的列数与表头不一致。")
    flags=bytearray([1])*len(rows)
    nonempty=bytearray([1])*len(rows)
    fields=[]
    matched=0
    for route in routes:
        p=route["field_check"]
        rules=headers(p)
        indices=[find_header(names,f) for f in rules]
        missing=[f["code"] for i,f in zip(indices,rules) if i is None]
        item=dict(name=route["name"],matched=bool(rules) and not missing,missing=missing)
        fields.append(item)
        if not item["matched"]:
            continue
        matched+=1
        counts=dict(empty=0,sentinel=0,invalid=0,valid=0)
        for j,row in enumerate(rows):
            states={cell(row[i],f) for i,f in zip(indices,rules)}
            status=next(k for k in counts if k in states)
            counts[status]+=1
            if status!="valid":
                flags[j]=0
            if status=="empty":
                nonempty[j]=0
        item.update(counts)
    return dict(rows=len(rows),matched=matched,fields=fields,
                joint_valid=sum(flags) if matched and rows else None,
                joint_nonempty=sum(nonempty) if matched and rows else None,
                note="只统计匹配的原始列。按已知列规则排除缺失码和格式异常，其余列只查非空。未核对单位、样本范围或取数权限。")
