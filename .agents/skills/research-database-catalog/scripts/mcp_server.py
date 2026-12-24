#!/usr/bin/env python3
"""LuWen stdio MCP server. Exposes only read operations on the bundled catalog."""
import argparse
import json
import sys
from urllib.error import URLError

import discovery as api
from study import assess_message, specification
from public_data import available,TIMESETS, WEATHER, query_data, page, list_places, items

SUPPORTED = ("2025-11-25","2025-06-18","2025-03-26","2024-11-05")
MAX_LINE = 1024*1024
LIMIT = {"type":"integer","minimum":1,"maximum":40}
PLACE = {"type":"array","items":{"type":"string","maxLength":64},"minItems":1,"maxItems":220}
QUERY = {"type":"string","minLength":1,"maxLength":12000}
ENTRY = {"type":"string","minLength":1,"maxLength":120}
YEAR = {"type":"integer","minimum":1800,"maximum":2200}
ACCESS = {"type":"string","enum":["all","public","campus","trial"]}
EXCLUDE = {"type":"array","maxItems":60,"items":ENTRY}


def tool(name,description,props,required=()):
    return {"name":name,"description":description,
        "inputSchema":{"type":"object","properties":props,"required":list(required),"additionalProperties":False},
        "annotations":{"readOnlyHint":True,"destructiveHint":False,"idempotentHint":True,"openWorldHint":False}}


def definitions(online=False):
    opts={"access":ACCESS,"exclude":EXCLUDE,"limit":LIMIT}
    data=available()
    values={"compare":{"type":"string","enum":list(data["xiamen"]),"description":"Optional second Xiamen measure, matched on common years or months."},
            "measure":{"type":"string","enum":list(data["xiamen"]),"description":"xiamen: "+", ".join(k+" "+v["name"] for k,v in data["xiamen"].items())},
            "course":{"type":"string","enum":list(data["student"]["course"]),"description":"student: mat (math) or por (Portuguese)."},
            "feature":{"type":"string","enum":list(data["student"]["feature"]),"description":"student: group by one attribute. No year filter."},
            "dataset":{"type":"string","enum":list(TIMESETS)},"countries":PLACE,
            "indicators":{"type":"array","items":ENTRY,"minItems":1,"maxItems":35},
            "start":YEAR,"end":YEAR,"mode":{"type":"string","enum":list(WEATHER)},
            "threshold":{"type":"number","minimum":0.1,"maximum":100},
            "offset":{"type":"integer","minimum":0,"maximum":20000},
            "limit":{"type":"integer","minimum":1,"maximum":500}}
    batch=tool("luwen_batch","Read local public data. world needs arrays of ISO3 countries and indicator codes, or ['ALL']. Year bounds are inclusive. Weather is Xiamen station only: avg, warm, hot, mm, wet. xiamen selects one statistical table by measure. student returns Portuguese secondary-school group means, never individual records. Missing values stay null. Use next_offset to page.",values,["dataset"])
    if online:
        values["live"]={"type":"boolean","description":"Opt in to sending only WDI codes and dates to api.worldbank.org, max 40 places and 10 indicators."}
        batch["annotations"]["openWorldHint"]=True
        batch["description"]+=" Set live=true to refresh selected WDI data from the World Bank."
    def string(maximum):
        return {"type":"string","minLength":1,"maxLength":maximum}
    def array(item, maximum, minimum=0):
        return {"type":"array","items":item,"minItems":minimum,"maxItems":maximum}
    def obj(fields,required):
        return {"type":"object","properties":fields,"required":required,"additionalProperties":False}
    variable=obj({"name":string(80),"measure":string(500),"terms":array(string(80),4),"source":string(100),
                  "role":{"type":"string","enum":["x","y","control","group","mediator","moderator","instrument","id","indicator"]},
                  "mode":{"type":"string","enum":["lookup","calculate","collect","manual"]},
                  "databases":array(string(64),3)},["name","measure"])
    request=obj({k:v for k,v in values.items() if k not in ("limit","offset","live")},["dataset"])
    request["type"]=["object","null"]
    plan=obj({"question":string(500),"unit":string(500),"method":string(1000),
              "variables":array(variable,8,1),"steps":array(string(600),6,1),
              "limitation":string(800),"fallback":string(800),"request":request},
             ["question","unit","method","variables","steps","limitation","fallback"])
    sample=obj({"columns":array(string(160),100,1),
                "rows":array(array({"type":"string","maxLength":256},100,1),200)},["columns"])
    sample["description"]="Optional public, non-sensitive sample only. Ordered headers and up to 200 string rows. For private files use study.py --sample locally."
    return [
        tool("luwen_study","Check a design or web-exported plan. Supply raw fields in measure, optional terms and database names. Use mode=manual for required self-collection. Returns source-specific evidence, missing inputs, coverage and optional sample counts. Document locations require extraction, schema does not imply access. Use connected_tools for names only, never secrets. No external connectors are invoked.",
            {"plan":plan,"public_only":{"type":"boolean"},"connected_tools":array(string(140),50),"exclude":EXCLUDE,"sample":sample},["plan"]),
        tool("luwen_wish","Interpret a research question. Return evidence candidates, sample limitations and available public observations. Do not infer causality or treat access as verified.",{"query":QUERY,"start":YEAR,"end":YEAR,**opts},["query"]),
        tool("luwen_sources","Find sources, compare alternatives or locate a variable or paper excerpt. Use a short query.",{"query":QUERY,"field":ENTRY,**opts},["query"]),
        tool("luwen_source","Get official access links, notices and optional tools for a source ID.",{"id":ENTRY},["id"]),
        tool("luwen_tools","Look up batch tools, official documentation, output formats and access restrictions. Archived or untested tools are not proof of access.",
             {"query":ENTRY,"kind":{"type":"string","enum":["MCP","API","SDK","Skill","CLI","导出工具"]},"access":ACCESS,"limit":LIMIT,"include_archived":{"type":"boolean"}}),
        tool("luwen_datasets","List the available data, supported weather thresholds, city measures, courses and grouping codes.",{}),
        tool("luwen_indicators","Search WDI indicator codes with Chinese or English words. With no query, list all available indicators.",{"query":ENTRY}),
        tool("luwen_countries","Look up ISO3 economy codes by name or abbreviation.",{"query":ENTRY}),
        batch,
        tool("luwen_changes","Show library catalog changes and the snapshot date. Missing IDs do not prove cancellation.",{})]


def validate(v,schema):
    target=schema.get("type")
    if target==["object","null"]:
        if v is None:return
        target="object"
    match target:
        case "integer":
            ok=type(v) is int
        case "number":
            ok=type(v) in (float,int)
        case "string":
            ok=isinstance(v,str) and schema.get("minLength",0)<=len(v.strip())<=schema.get("maxLength",12000)
        case "array":
            ok=isinstance(v,list) and schema.get("minItems",0)<=len(v)<=schema["maxItems"]
            if ok:
                for x in v:
                    validate(x,schema["items"])
        case "boolean":
            ok=type(v) is bool
        case "object":
            ok=isinstance(v,dict) and not set(v)-schema["properties"].keys() and not set(schema["required"])-v.keys()
            if ok:
                for k,x in v.items():
                    validate(x,schema["properties"][k])
        case _:
            ok=False
    if not ok or ("enum" in schema and v not in schema["enum"]):
        raise ValueError("工具参数名称、类型、长度或取值错误，请参照 inputSchema。")
    if schema.get("type") in ("integer","number") and not schema["minimum"]<=v<=schema["maximum"]:
        raise ValueError("数值超出允许范围")


def call(name,args):
    if name=="luwen_study":
        return assess_message(**args)
    if name=="luwen_wish":
        return api.wish(**args)
    if name=="luwen_sources":
        return api.explore(**args)
    if name=="luwen_source":
        return api.details(args["id"])
    if name=="luwen_tools":
        return api.tools_for(**args)
    if name=="luwen_datasets":
        return available()|{"research_format":specification()["format"],"design":specification()["design"]}
    if name=="luwen_indicators":
        return {"indicators":items(**args)}
    if name=="luwen_countries":
        return {"countries":list_places(**args)}
    if name=="luwen_changes":
        return api.changes()
    if name=="luwen_batch":
        return page(query_data(**{k:v for k,v in args.items() if k not in ("limit","offset")}),
                    limit=args.get("limit",100),offset=args.get("offset",0))
    raise ValueError("未知工具")


class Server:
    def __init__(self,online=False):
        self.tools={row["name"]:row for row in definitions(online)}
        self.initialized=False

    def handle(self,message):
        ident=message.get("id") if isinstance(message,dict) else None
        def error(code,desc):
            return {"jsonrpc":"2.0","id":ident,"error":{"code":code,"message":desc}}
        if not isinstance(message,dict) or message.get("jsonrpc")!="2.0" or not isinstance(message.get("method"),str):
            return error(-32600,"Invalid request")
        method=message["method"]
        if "id" not in message:
            return None
        if type(ident) not in (int,str):
            return error(-32600,"Invalid request ID")
        params=message.get("params",{})
        if not isinstance(params,dict):
            return error(-32602,"Invalid params")
        if method=="initialize":
            version=params.get("protocolVersion")
            if not isinstance(version,str):
                return error(-32602,"Missing protocolVersion")
            self.initialized=True
            result={"protocolVersion":version if version in SUPPORTED else SUPPORTED[0],
                    "serverInfo":{"name":"luwen","version":"2.7.0"},
                    "capabilities":{"tools":{"listChanged":False}}}
        elif method=="ping":
            result={}
        elif not self.initialized:
            return error(-32002,"Initialize first")
        elif method=="tools/list":
            result={"tools":list(self.tools.values())}
        elif method=="tools/call":
            name=params.get("name")
            args=params.get("arguments",{})
            if not isinstance(name,str) or name not in self.tools:
                return error(-32602,"Unknown tool")
            try:
                validate(args,self.tools[name]["inputSchema"])
                value=call(name,args)
                result={"content":[{"type":"text","text":json.dumps(value,ensure_ascii=False,separators=(",",":"),allow_nan=False)}],
                        "structuredContent":value,"isError":False}
            except (ValueError,TypeError,KeyError,URLError,OSError) as exc:
                result={"content":[{"type":"text","text":str(exc) if isinstance(exc,ValueError) else "无法读取数据，请核对请求范围与网络。"}],"isError":True}
        else:
            return error(-32601,"Method not found")
        return {"jsonrpc":"2.0","id":ident,"result":result}


def main():
    parser=argparse.ArgumentParser(description="鹭问 MCP · 标准输入输出，默认离线")
    parser.add_argument("--allow-world-bank",action="store_true",help="开放世界银行代码查询，需要调用方同时给出 live=true")
    server=Server(parser.parse_args().allow_world_bank)
    while True:
        raw=sys.stdin.buffer.readline(MAX_LINE+1)
        if not raw:
            return
        try:
            if len(raw)>MAX_LINE:
                while raw and not raw.endswith(b"\n"):
                    raw=sys.stdin.buffer.readline(MAX_LINE+1)
                raise ValueError()
            obj=json.loads(raw.decode("utf-8-sig"))
            response=server.handle(obj)
        except (ValueError,UnicodeError,RecursionError):
            response={"jsonrpc":"2.0","id":None,"error":{"code":-32700,"message":"Parse error"}}
        except Exception:
            response={"jsonrpc":"2.0","id":None,"error":{"code":-32603,"message":"Internal error"}}
        if response is not None:
            sys.stdout.buffer.write((json.dumps(response,ensure_ascii=True,allow_nan=False,separators=(",",":"))+"\n").encode("utf-8"))
            sys.stdout.buffer.flush()


if __name__=="__main__":
    main()
