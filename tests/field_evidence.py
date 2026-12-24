"""Offline negative controls for field checks and scope. No personal data."""
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/".agents/skills/research-database-catalog/scripts"))
import study


def design(question, pairs, request=None):
    return dict(question=question, unit="一行一条记录", method="分组比较", steps=["核对原表与测量口径。"],
                variables=[dict(name=name, measure=measure, terms=[]) for name, measure in pairs],
                request=request, limitation="注意样本范围。", fallback="缩小时间范围。")


def route(question, pairs, **kwargs):
    report, _ = study.assess(design(question, pairs), **kwargs)
    return report["routes"]


class FieldEvidence(unittest.TestCase):
    def test_student_schema(self):
        a, b, c = route("日本和韩国 PISA 2022 学生记录", [
            ("国家", "取 CNT"), ("抽样标识", "取 CNTSCHID 和 CNTSTUID"), ("家庭收入", "以 ESCS 代替")])
        self.assertEqual(a["field_check"]["sample_counts"], dict(JPN=5760, KOR=6454))
        self.assertEqual(b["field_check"]["code"], "CNTSCHID + CNTSTUID")
        self.assertEqual(c["field_check"]["status"], "gap")
        self.assertFalse(c["candidates"])
        for q in ["2018 年 PISA 学生", "2022 年中国大陆 PISA 记录", "2022 年 PISA 大学生"]:
            v, = route(q, [("数学成绩", "数学分数")])
            self.assertFalse(v["candidates"])
            self.assertEqual(v["field_check"]["status"], "gap")

    def test_measurement_precedence(self):
        q = "NHANES 2017–2018 体格检查"
        a,b,c = route(q, [("首次收缩压","BPXOSY1 读数"), ("首次收缩压","听诊法"),
                          ("收入水平","家庭收入贫困比")])
        self.assertEqual([r["field_check"]["code"] for r in (a,b,c)],["BPXOSY1","BPXSY1","INDFMPIR"])
        later, = route("2019 至 2020 年 NHANES", [("首次收缩压","首次收缩压")])
        self.assertNotIn("code",later["field_check"])
        calc,measured = route("晶体材料比较", [("组成","化学式与原子分数"),("光学带隙","光致发光实验测量值")])
        self.assertNotIn("rd-pisa",{s["id"] for s in calc["candidates"]})
        self.assertNotIn("code",measured["field_check"])
        self.assertNotIn("tech-mp",{s["id"] for s in measured["candidates"] if s["basis"]=="schema"})

    def test_frequency_and_access(self):
        generic,five_year,quoted = route("美国国债不同报价", [
            ("美债收益率","逐日值，期限未定"),("五年期美债收益率","五年期美国国债收益率"),
            ("10年期美债收益率","美国10年期国债收益率日收盘")])
        self.assertTrue(all("code" not in r["field_check"] for r in (generic,five_year)))
        self.assertEqual(quoted["field_check"]["status"],"proxy")
        public, = route("A 股行情", [("指数收益率","沪深300收盘点位")],public_only=True)
        self.assertNotIn("code",public["field_check"])
        self.assertTrue(public["candidates"])
        self.assertTrue(all(s["kind"]=="公开" for s in public["candidates"]))

    def test_grid(self):
        a,b,c,d = route("2023 年夏季，按网格比较植被和地表温度", [
            ("网格编号", "由原点生成"), ("建成区比例", "取建成区面积"),
            ("白天地表温度", "MODIS MOD11A2"),("夜间地表温度", "MOD11A2 夜间")], public_only=True)
        self.assertFalse(a["candidates"])
        self.assertEqual(a["field_check"]["status"], "derived")
        self.assertEqual(b["field_check"]["status"], "proxy")
        self.assertEqual([s["id"] for s in c["candidates"]], ["geo-mod11a2"])
        self.assertIn("Night", d["field_check"]["code"])
        old, = route("2023 年城市土地利用", [("建成区比例", "ESA WorldCover")])
        self.assertEqual(old["field_check"]["status"], "proxy")

    def test_summary_is_not_a_measurement(self):
        for q, dataset, field in [("系外行星的特征","planet","轨道周期"),("MoMA 入藏作品","museum","作者性别")]:
            report, table = study.assess(design(q, [(field, field)], {"dataset":dataset}))
            self.assertIsNone(table)
            self.assertEqual(report["evidence"]["status"], "unavailable")
            self.assertIn("汇总表", report["evidence"]["issues"][0])

    def test_coverage(self):
        a, b = route("2015 至 2024 年凌星与径向速度发现的系外行星", [
                    ("公转周期", "PS 默认解"), ("行星特征", "pl_rade 与 pl_bmasse")])
        self.assertIn("径向速度", a["field_check"]["counts"])
        self.assertGreater(a["field_check"]["counts"]["径向速度"]["limits"], 0)
        self.assertIn("pl_bmasse", b["field_check"]["counts"]["凌星"])
        work, = route("MoMA 1990 至 2010 年入藏作品", [("女性创作者占比","按入藏年计数")])
        counts = work["field_check"]["counts"]
        self.assertGreater(counts["rows"], counts["Gender"])
        self.assertGreaterEqual(counts["Gender"], counts["binary"])
        a,b,c = route("日本 2000 至 2023 年 WDI", [
            ("总和生育率", "年度值"), ("女性劳动参与率", "年度值"), ("总和生育率年度变化", "年差")])
        self.assertEqual(len(a["field_check"]["joint_years"]), 24)
        self.assertEqual(b["field_check"]["counts"], {"JPN":24})
        self.assertEqual(c["field_check"]["counts"], {"JPN":23})

    def test_filters_and_market(self):
        v, = route("2010 至 2019 年美国标普500", [("标普500指数","收盘值")])
        self.assertEqual(v["field_check"]["status"], "partial")
        shock, = route("2024 年美联储", [("政策意外", "事件表 MPS")])
        self.assertEqual(shock["field_check"]["status"], "gap")
        v, = route("2019 年美国 VIX", [("VIX 指数","日收盘价")], exclude=["cboe-vix"])
        self.assertFalse(v["candidates"])
        self.assertEqual(v["field_check"]["status"], "filtered")
        table, = route("日本各市 2010 年人均 GDP", [("人均 GDP","世界银行 WDI NY.GDP.PCAP.KD")])
        self.assertNotIn("ext-world-bank-wdi", [s["id"] for s in table["candidates"]])


if __name__ == "__main__":
    unittest.main()
