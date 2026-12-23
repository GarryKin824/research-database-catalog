"""Regional and education queries. Patterns shared with the web interface."""
import re

from atlas_data import dataset, local_data


def matching_tables(text):
    terms=dataset()["terms"]
    if not re.search(terms["xm"],text):
        return []
    data=local_data()
    scores=[]
    for tid,title in data["catalog"].items():
        label=re.split(r"[（(]",title)[0].removeprefix("历年").removesuffix("情况")
        score=12 if label in text else 0
        if tid in terms["tableTerms"] and re.search(terms["tableTerms"][tid],text):
            score+=7
        ignore={"情况","厦门","门市","全市","基本","历年","分区","各区","经济","企业","主要","统计","居民","以上","年度","年末","实际","普通","学校","数量","生产","人口","指数","社会","消费","全体","收入","地区"}
        score+=sum(1 for i in range(len(label)-1) if label[i:i+2] in text and label[i:i+2] not in ignore)
        if score>=2:
            scores.append((score,dict(id=tid,title=title,url=data["base"]+tid+".html")))
    return [v for _,v in sorted(scores,key=lambda pair:-pair[0])[:4]]


def match_domain(text,start,end):
    rules=dataset()["terms"]
    test=lambda p:bool(re.search(p,text))
    if not test(rules["xm"]) and not test(rules["denyStudent"]) and not test(rules["other"]):
        keys=[k for k,pat in rules["study"].items() if test(pat)]
        if (len(keys)==1 and test("成绩|分数|学业|期末|考得|考分|g3|student performance")
              and test("学生|中学|高中|葡萄牙|课程|数学|student performance|uci") and not (start or end)):
            return dict(dataset="student",feature=keys[0],course="por" if test("葡萄牙语|葡语") else "mat")
    if not test(rules["xm"]) or test(rules["other"]) or test(rules["unsupported"]):
        return None
    monthly=test(rules["temporal"])
    if not test(rules["unit"]) and not test("农村|人均工资收入|户籍|老龄|出生|死亡|流动人口|人均消费|人口密度|同比增速|每平方|实际gdp|实际生产|增长率|占比变化|岛外|投资|手机|生活成本|疫情|为什么|原因"):
        for left,right,x,y in rules["combo"]:
            if test(x) and test(y):
                month=local_data()["city"][left]["dimension"]=="月份"
                if month and not (monthly or start==end==2025):
                    return None
                if monthly and not month:
                    return None
                return dict(dataset="xiamen",measure=left,compare=right,start=start,end=end)
    if test(rules["cause"]):
        return None
    if (monthly or start==end==2025) and not test("高温日|大雨|暴雨|小时|预报|极端|达标|阈值|岛外|哪天|夏季|夏天|冬天|夏日|[0-9]+度|超过|低于|最高气温记录|日最高|单日|最冷的一天|最热的一天") and not test(rules["unit"]):
        rain=test("雨量|降雨|降水|下雨|雨天|雨日|最多雨|雨最多|雨最少|雨下得|下了多少雨|下的雨")
        temp=test("气温|最冷|最热|最暖|最凉|温度")
        if rain!=temp:
            key="temp" if temp else ("rain_days" if test("天数|日数|雨天|雨日|几天|多少天") else "rain")
            return dict(dataset="xiamen",measure=key,start=start,end=end)
    keys=[]
    for k,pattern,deny in rules["city"]:
        if not test(pattern) or test(deny):
            continue
        if k in ("college","xmu") and not test(rules["studentCount"]):
            continue
        if k=="college" and "xmu" in keys:
            continue
        if k not in ("urban","pop","gdp") and test(rules["unit"]):
            continue
        if monthly and k!="house":
            continue
        if k in ("pop","gdp") and test("岛内|岛外"):
            k="island_pop" if k=="pop" else "island_output"
        elif k=="gdp" and test(rules["unit"]):
            k="output"
        keys.append(k)
    if len(keys)==1:
        return dict(dataset="xiamen",measure=keys[0],start=start,end=end)
    return None


def local_result(dataset_id,meta,measure,course,feature,start,end,compare=None):
    data=local_data()
    if compare:
        keys=[measure,compare]
        if dataset_id!="xiamen" or measure==compare or any(k not in data["city"] for k in keys):
            raise ValueError("compare 需要两个不同的厦门指标")
        a,b=[data["city"][k] for k in keys]
        if a["dimension"]!=b["dimension"] or any(k in ("output","island_pop","island_output") for k in keys):
            raise ValueError("请使用相同频率和空间范围的全市统计量")
        left,right=[local_result(dataset_id,dict(meta),k,course,feature,start,end) for k in keys]
        num=2 if a["dimension"]=="月份" else 1
        by_time={tuple(v[:num]):v[num] for v in right["rows"]}
        rows=[[*v[:num],v[num],by_time[tuple(v[:num])]] for v in left["rows"] if tuple(v[:num]) in by_time]
        if not rows:
            raise ValueError("所选时段没有共同观测")
        lo,hi=rows[0][0],rows[-1][0]
        meta.update(measure=measure,compare=compare,start=lo,end=hi,clipped=bool(start and start<lo or end and end>hi),
            source=[left["meta"]["source"],right["meta"]["source"]],note="按共同时间配对，取各表首个指标。"+a["note"]+b["note"])
        labels=[t["name"]+(" · "+t["columns"][0] if len(t["columns"])>1 and t["columns"][0]!="全市" else "")+("（"+t["unit"]+"）" if t["unit"] else "") for t in (a,b)]
        return dict(meta=meta,columns=[*left["columns"][:num],*labels],row_count=len(rows),rows=rows)
    if dataset_id=="student":
        if measure or start or end:
            raise ValueError("student 无年度维度，仅支持 course 与 feature")
        key=course or "mat"
        group=feature or "studytime"
        if key not in data["student"] or group not in data["student"][key]["features"]:
            raise ValueError("请核对课程和分组字段")
        course_data=data["student"][key]
        t=course_data["features"][group]
        meta.update(course=key,subject=course_data["name"],feature=group,n=course_data["n"],
                    note="葡萄牙两所中学。按课程单独统计 G3，0–20 分，零分计入。两门课程有重复学生，不合并人数。描述差异不代表因果。",
                    source="https://doi.org/10.24432/C5TG7T",credit="Cortez, P. (2008). Student Performance. UCI, CC BY 4.0. Group means calculated by LuWen.")
        cols=[t["label"],"末次成绩均值（满分20）","人数"]
        rows=t["rows"]
    else:
        if course or feature:
            raise ValueError("xiamen 只使用 measure 选择统计表")
        key=measure or "pop"
        if key not in data["city"]:
            raise ValueError("请使用有效的厦门统计表代码")
        t=data["city"][key]
        monthly=t["dimension"]=="月份"
        lo,hi=(2025,2025) if monthly else (t["rows"][0][0],t["rows"][-1][0])
        beg,last=max(lo,start or lo),min(hi,end or hi)
        if beg>last:
            raise ValueError(f"该表覆盖 {lo}–{hi} 年。")
        meta.update(measure=key,name=t["name"],unit=t["unit"],start=beg,end=last,
                    clipped=bool(start and start<lo or end and end>hi),note=t["note"])
        cols=[t["dimension"],*t["columns"]]
        rows=[r for r in t["rows"] if monthly or beg<=r[0]<=last]
        if monthly:
            cols=["年份",*cols]
            rows=[[2025,*r] for r in rows]
            if t.get("annual") is not None:
                meta["annual"]=t["annual"]
        if t.get("tid"):
            meta.update(source=data["base"]+t["tid"]+".html",credit="厦门市统计局《2026 年厦门经济特区年鉴》表 "+t["tid"])
        else:
            meta.update(source={str(y):t["links"][str(y)] for y in range(beg,last+1)},credit="厦门市统计局历年统计公报")
    return dict(meta=meta,columns=cols,row_count=len(rows),rows=rows)
