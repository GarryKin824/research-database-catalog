"""Optional integration check using the official MCP Python SDK 1.x."""
import asyncio
import json
from pathlib import Path
import sys
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

ROOT=Path(__file__).resolve().parents[1]
SERVER=ROOT/".agents/skills/research-database-catalog/scripts/mcp_server.py"


async def test(server=SERVER,online=False):
    params=StdioServerParameters(command=sys.executable,args=["-X","utf8",str(server)]+(["--allow-world-bank"] if online else []))
    async with stdio_client(params) as (reader,writer):
        async with ClientSession(reader,writer) as session:
            ready=await session.initialize()
            tools=(await session.list_tools()).tools
            assert len(tools)==10
            print("protocol",ready.protocolVersion,"tools",len(tools))
            async def run(name,**kwargs):
                result=await session.call_tool("luwen_"+name,kwargs)
                assert not result.isError, result.content
                assert json.loads(result.content[0].text)==result.structuredContent
                return result.structuredContent
            info=await run("wish",query="中国和日本的预期寿命差距缩小了吗？")
            assert info["request"]["countries"]==["CHN","JPN"]
            assert (await run("sources",query="遥感地表温度"))["items"]
            assert (await run("source",id="13543612"))["source"]["kind"]=="馆藏"
            toolset=await run("tools",query="北大法宝",kind="MCP")
            assert toolset["count"]>=1
            assert len((await run('indicators'))["indicators"])==35
            assert (await run('countries',query="日本"))["countries"][0]["id"]=="JPN"
            assert len((await run("changes"))["added"])==5
            req=dict(dataset="world",countries=["CHN","JPN"],indicators=["SP.DYN.LE00.IN","SP.DYN.TFRT.IN"],start=1990,end=2024)
            batch=await run("batch",**req,limit=23)
            assert batch["row_count"]==70 and batch["next_offset"]==23 and len(batch["rows"])==23
            tail=await run("batch",**req,offset=23)
            assert tail["next_offset"] is None and len(tail["rows"])==47
            assert len((await run("datasets"))["xiamen"])==19
            joint=await run('batch',dataset='xiamen',measure='temp',compare='rain',start=2025)
            assert joint["rows"][6]==[2025,7,28.6,457.8]
            city=await run("wish",query="厦门岛内和岛外，哪里的人口增长更快？")
            assert city["request"]["measure"]=="island_pop"
            assert city["observations"]["rows"][-1]==[2025,208.5,328.0]
            assert (await run("batch",dataset="xiamen",measure="rain",start=2025))["row_count"]==12
            assert (await run("batch",dataset="student",course="por",feature="absences"))["meta"]["n"]==649
            plan=dict(question="厦门岛内与岛外常住人口变化有何差异？",unit="年度、岛内和岛外",method="比较同期首末变化",variables=[dict(name="常住人口",measure="按行政区汇总，万人",terms=["厦门统计年鉴"])],steps=["核对起止年并作差"],limitation="年末存量不等于迁入量",fallback="报告共同年份",request=city["request"])
            checked=await run("study",plan=plan,public_only=True)
            assert checked["evidence"]["complete_rows"]==16
            assert round(checked["evidence"]["last_minus_first"][0]["differences"]["岛外"],1)==159.5
            assert all(x["kind"]=="公开" for x in checked["routes"][0]["candidates"])
            small=await run("study",plan=plan|dict(request=None))
            assert small["evidence"]["status"]=="not_requested"
            bad=await run("study",plan=plan|dict(question="本校大学生出勤情况",unit="大学生",request=dict(dataset="student",course="mat",feature="absences")))
            assert bad["evidence"]["status"]=="unavailable"
            hints=await run("study",plan=plan|dict(variables=[dict(name="CSMAR",measure="元数据核对")],request=None),connected_tools=["csmar-web-mcp"])
            assert hints["routes"][0]["candidates"][0]["tools"][0]["host_matches"]==["csmar-web-mcp"]
            forbidden=await session.call_tool("luwen_study",{"plan":plan|dict(request={"dataset":"world","live":True})})
            assert forbidden.isError
            if online:
                real=await run("batch",**req,live=True)
                assert real["rows"]==batch["rows"]+tail["rows"]
            invalid=[{"dataset":"world","out":"x.csv"},{"dataset":"weather","mode":"avg","threshold":99},{"dataset":"world","countries":["CHN"],"indicators":["unknown"]},{"dataset":"sea","offset":-1}]
            if not online:
                invalid.append(req|dict(live=True))
            for x in invalid:
                result=await session.call_tool("luwen_batch",x)
                assert result.isError
            print("OK: all operations, missing/cross-page results, invalid requests",len(invalid),"live",online)


if __name__=="__main__":
    asyncio.run(test(online="--live" in sys.argv))
