"""Independent positive and negative controls for source-level field evidence."""
import json
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from field_evidence import design,route,study
import discovery


class Availability(unittest.TestCase):
    def test_switch_select_filter(self):
        plan=design("期刊论文的传播", [("被引次数","论文累计被引次数")])
        row=study.assess(plan)[0]["routes"][0]
        self.assertEqual(row["field_check"]["code"],"cited_by_count")
        alt=next(s for s in row["candidates"] if s["id"]=="tech-cr")
        self.assertEqual(alt["field_check"]["code"],"is-referenced-by-count")
        row=study.assess(plan,exclude=["tech-oa"])[0]["routes"][0]
        self.assertEqual(row["field_check"]["code"],"is-referenced-by-count")
        self.assertNotIn("tech-oa",json.dumps(row))
        plan["variables"][0]["source"]="tech-cr"
        self.assertEqual(study.assess(plan)[0]["routes"][0]["field_check"]["source"],"tech-cr")
        plan["variables"][0]["source"]="13543632"
        self.assertEqual(study.assess(plan)[0]["routes"][0]["field_check"]["status"],"unchecked")
        r,=route("仅用 Crossref 查询学术论文",[("被引次数","累计被引次数")])
        self.assertNotIn("tech-oa",[s["id"] for s in r["candidates"]])

    def test_archive_and_unknowns(self):
        q="近代报纸广告版面与计价方式"
        pos,cost=route(q,[("广告面积","按栏目测量"),("版面容量与价目","查原报与折扣")])
        self.assertEqual(pos["field_check"]["status"],"extract")
        self.assertEqual(cost["field_check"]["status"],"incomplete")
        self.assertIn("unresolved",[x["status"] for x in cost["field_check"]["parts"]])
        self.assertNotIn("code",cost["field_check"])
        public,=route(q,[("广告面积","按原版测量")],public_only=True)
        self.assertNotIn("13544462",json.dumps(public))
        for q,pair in [("研究英国报刊广告",("广告面积","原报版面")),
                       ("美国法院民事一审",("受理法院","法院名称"))]:
            self.assertFalse(route(q,[pair])[0]["candidates"])
        self.assertFalse(route("中国民事一审判决",[("审理周期","取立案日期与结案日期")])[0]["field_check"].get("code"))
        self.assertEqual(route("民事一审判决",[("审理天数","以立案日期至结案日期计算")])[0]["field_check"]["status"],"incomplete")

    def test_competing_inputs(self):
        a,b=route("汇率变化的测量",[
            ("美元兑人民币汇率","中间价或即期汇率"),("美元兑人民币即期汇率","在岸交易日收盘")])
        self.assertEqual(a["field_check"]["status"],"choose")
        self.assertNotIn("code",a["field_check"])
        self.assertEqual(b["field_check"]["source"],"cn-fx")
        opt=next(s for s in b["candidates"] if s["id"]=="16044525")
        self.assertEqual(opt["basis"],"incomplete")
        self.assertIn("16:30",opt["field_check"]["note"])
        d,=route("晶体结构的来源",[("结构来源","实验解析或理论衍生")])
        self.assertEqual(d["field_check"]["status"],"incomplete")

    def test_cycle_and_column_policy(self):
        for q,code,n in [("NHANES 2017–2018","BPQ050A",1942),("NHANES 2021–2023","BPQ150",2965)]:
            row,=route(q,[("用药情况","当前是否服用降压药")])
            self.assertEqual(row["field_check"]["code"],code)
            self.assertEqual(row["field_check"]["parts"][0]["valid"],n)
        for q,measure in [("NHANES 2021–2023","BPQ050A 当前服用降压药"),
                          ("NHANES 2017–2018","降压药 BPQ999"),("NHANES","降压药"),
                          ("NHANES 2017–2018","当前是否服用降压药 BPQ020"),
                          ("NHANES 2017–2018","2021–2023 年的 BPQ150"),
                          ("NHANES 2017–2023","降压药"),("NHANES 2019–2020","BPQ050A"),
                          ("NHANES 2017–2018","disease stage"),("中国居民 NHANES 2017–2018","RIDAGEYR")]:
            self.assertNotIn("code",route(q,[("问卷记录",measure)])[0]["field_check"])
        self.assertEqual(route("NHANES 2017–2018",[("原始问卷","DIQ160")])[0]["field_check"]["code"],"DIQ160")
        wanted=["BMXBMI","RIDAGEYR","RIDRETH3","BPXSY1","BPQ050A","RIAGENDR"]
        info=study.assess(design("NHANES 2017–2018，20岁及以上",[(k,k) for k in wanted]))[0]["joint_coverage"]
        self.assertEqual((info["valid"],info["total"]),(1563,5569))

    def test_sample_aggregate_only(self):
        plan=design("NHANES 2017–2018",[("用药","BPQ050A"),("族裔","RIDRETH3")])
        sample=dict(columns=["bpq050a","RIDRETH3","unrelated"],
                    rows=[["1","7","private-example"],["7","1",""],["9.0","1",""],["5","1",""],["","2",""]])
        report=study.assess(plan,sample=sample)[0]
        stats=report["sample_check"]
        self.assertEqual((stats["joint_nonempty"],stats["joint_valid"]),(4,1))
        self.assertEqual([stats["fields"][0][k] for k in ("empty","sentinel","invalid","valid")],[1,2,1,1])
        self.assertEqual(stats["fields"][1]["valid"],5)
        self.assertNotIn("private-example",json.dumps(report)+study.markdown(report))
        self.assertNotIn("unrelated",json.dumps(report))
        with self.assertRaises(ValueError):
            study.assess(plan,sample=dict(columns=["code","CODE"],rows=[]))
        with self.assertRaises(ValueError):
            study.assess(plan,sample=dict(columns=["a"],rows=[["x","y"]]))
        self.assertIsNone(study.assess(plan,sample=dict(columns=["BPQ050A"]))[0]["sample_check"]["joint_valid"])

    def test_negative_controls(self):
        row,=route("论文被引和出版时间",[("被引次数","仅取三年被引次数")])
        self.assertNotIn("code",row["field_check"])
        own,=route("物种调查",[("经纬度","现场测量物种坐标")])
        self.assertFalse(own["candidates"])
        pos,err=route("鸟类 GBIF 样本",[("经纬度","两个方向的经纬度"),("定位误差","坐标不确定性")])
        self.assertEqual(pos["field_check"]["code"],"decimalLatitude + decimalLongitude")
        self.assertEqual(err["field_check"]["probe"]["counts"],{"coordinateUncertaintyInMeters":14})
        self.assertNotIn("decimalLatitude",err["field_check"]["probe"]["counts"])
        w=discovery.explore("大都会艺术博物馆的作者国籍")
        self.assertTrue(any(t.get("field_check",{}).get("code")=="artistNationality" for t in w["items"]))
        self.assertFalse(any(t.get("field_check") for t in discovery.explore("大都会艺术博物馆的作者国籍",exclude=["hum-met"])["items"]))


if __name__=="__main__":
    unittest.main()
