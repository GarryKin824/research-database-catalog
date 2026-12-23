"""Build a local marketplace for Codex and Claude Code without invoking either client."""
import argparse
import json
import os
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / ".agents/skills/research-database-catalog"
VERSION = "2.1.1"


def emit(path, document):
    path.parent.mkdir(exist_ok=True,parents=True)
    path.write_text(json.dumps(document, ensure_ascii=False, indent=2)+"\n", encoding="utf-8",newline="\n")


def build(target, platform):
    if target.exists() and any(target.iterdir()):
        raise ValueError("Choose a new, empty marketplace directory.")
    plugin = target / "plugins/luwen"
    skill = plugin / "skills/research"
    for folder in ("scripts","assets","references","agents"):
        for p in sorted((SKILL/folder).glob("*")):
            if not p.is_file() or p.suffix not in {".py",".json",".jsonl",".tsv",".md",".yaml"}:
                continue
            if p.name.startswith(("research_projects.","research_matches.")):
                raise ValueError("Do not bundle project data.")
            dst=skill / folder / p.name
            dst.parent.mkdir(parents=True,exist_ok=True)
            if p.suffix==".yaml":
                dst.write_text(p.read_text(encoding="utf-8-sig").replace("$research-database-catalog","$research"),encoding="utf-8")
            else:
                shutil.copyfile(p,dst)
    text=(SKILL/"SKILL.md").read_text(encoding="utf-8-sig")
    (skill/"SKILL.md").write_text(text.replace("name: research-database-catalog","name: research",1),encoding="utf8",newline="\n")
    shutil.copyfile(ROOT/"LICENSE",plugin/"LICENSE")
    shutil.copyfile(ROOT/"scripts/PLUGIN.md",plugin/"README.md")
    short="从研究想法设计可执行的方案，试取数据、核对来源并导出结果。"
    common=dict(name="luwen",version=VERSION,description=short,license="MIT",author={"name":"LuWen contributors"})
    binary="py" if platform=="windows" else "python3"
    flags=(["-3.12"] if platform=="windows" else [])+["-B","-X","utf8"]
    relative="skills/research/scripts/mcp_server.py"
    emit(plugin/".codex-plugin/plugin.json",dict(**common,skills="./skills/",
        mcpServers="./codex-mcp.json",requires_local_executor=True,
        interface=dict(displayName="鹭问",shortDescription=short,longDescription=short,
                       category="Productivity",defaultPrompt=["帮我把研究想法变成可验证的方案，先核对可用数据，再做一次试算。"])))
    emit(plugin/"codex-mcp.json",{"mcpServers":{"luwen":dict(command=binary,args=[*flags,relative],cwd=".")}})
    emit(plugin/".claude-plugin/plugin.json",dict(**common,network={"hosts":["api.worldbank.org"]},mcpServers={"luwen":dict(
        command=binary,args=[*flags,"${CLAUDE_PLUGIN_ROOT}/"+relative])}))
    shutil.copyfile(ROOT/"scripts/luwen.png",plugin/".claude-plugin/icon.png")
    emit(target/".claude-plugin/marketplace.json",dict(name="luwen-research",description=short,owner={"name":"LuWen contributors"},
        plugins=[dict(name="luwen",source="./plugins/luwen",description=short,version=VERSION)]))
    emit(target/".agents/plugins/marketplace.json",dict(name="luwen-research",interface={"displayName":"鹭问"},
        plugins=[dict(name="luwen",source=dict(source="local",path="./plugins/luwen"),
            policy=dict(installation="AVAILABLE",authentication="ON_INSTALL"),category="Productivity")]))
    print("Built",platform,VERSION)


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("target",type=Path)
    parser.add_argument("--platform",choices=["windows","posix"],default="windows" if os.name=="nt" else "posix")
    args=parser.parse_args()
    build(args.target,args.platform)
