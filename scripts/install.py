#!/usr/bin/env python3
"""Install one verified LuWen package. Standard library only. No model/API credentials."""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
import tempfile
from http.client import HTTPException
from urllib.request import urlopen
import zipfile

VERSION = "2.7.0"
ORIGIN = "https://github.com/GarryKin824/research-database-catalog"
RAW = "https://raw.githubusercontent.com/GarryKin824/research-database-catalog"
PACKAGES = {
    "agent": "1f5bc33238b2a9738b4444a56aaa688202006252eab62f7ff8ee5d5356d4d1dd",
    "skill": "67d0a637de07c0ec56af6109e25829488bc45e29df3e61bf8acd0e1ffee3981a",
}
SKILL = "research-database-catalog"
MARKET = "luwen-research"
PLUGIN = "luwen@" + MARKET
SYSTEM = "windows" if os.name == "nt" else "posix"
LIMIT = 12 * 1024 * 1024


class SetupError(Exception):
    pass


def require(ok, message):
    if not ok:
        raise SetupError(message)


def run(argv, cwd=None, body="", timeout=40):
    """Keep client output local. Do not echo other clients' environments or credentials."""
    result = subprocess.run(argv, cwd=cwd, input=body, capture_output=True,
                            timeout=timeout, text=True, encoding="utf-8", errors="replace")
    require(result.returncode == 0, f"{Path(argv[0]).name} 执行失败，退出码 {result.returncode}。")
    return result.stdout.strip()


def get_package(kind, archive):
    name = f"luwen-{kind}.zip"
    if archive is not None:
        with archive.open("rb") as src:
            raw = src.read(LIMIT + 1)
    else:
        # Never run a command downloaded through a shell pipeline.
        locations = (f"{RAW}/v{VERSION}/docs/{name}",
                     f"{ORIGIN}/raw/refs/tags/v{VERSION}/docs/{name}")
        for url in locations:
            try:
                with urlopen(url, timeout=25) as response:
                    require(response.geturl().startswith("https://"), "安装包来源不支持 HTTPS。")
                    raw = response.read(LIMIT + 1)
                break
            except (OSError, HTTPException):
                continue
        else:
            raise SetupError(f"无法下载 {name}。可另行下载同版本文件，使用 --archive 指定它。")
    require(len(raw) <= LIMIT and hashlib.sha256(raw).hexdigest() == PACKAGES[kind],
            "安装包与指定版本不符，未运行其中的代码。")
    return raw


def unpack(raw, kind, out):
    prefix = ("luwen-agent/" + SYSTEM + "/") if kind == "agent" else SKILL + "/"
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        for entry in z.infolist():
            if not entry.filename.startswith(prefix) or entry.is_dir():
                continue
            name = entry.filename[len(prefix):]
            rel = PurePosixPath(name)
            require(name and not rel.is_absolute() and ".." not in rel.parts and
                    ":" not in name and "\\" not in name, "无效的文件路径。")
            target = out.joinpath(*rel.parts)
            target.parent.mkdir(exist_ok=True, parents=True)
            with target.open("xb") as stream:
                stream.write(z.read(entry))
    skill = out / "plugins/luwen/skills/research" if kind == "agent" else out
    require((skill / "SKILL.md").is_file() and (skill / "scripts/mcp_server.py").is_file(),
            "安装包不完整。")
    return skill.relative_to(out)


def linked(path):
    return path.is_symlink() or (hasattr(path, "is_junction") and path.is_junction())


def identical(source, target):
    """Read only expected installed files. Never load or replace extra code."""
    if linked(target) or not target.is_dir():
        return False
    for node in target.rglob("*"):
        if linked(node):
            return False
        rel = node.relative_to(target)
        if "__pycache__" in rel.parts or node.name == ".catalog-version.json":
            continue
        if not (source / rel).exists():
            return False
    for node in source.rglob("*"):
        other = target / node.relative_to(source)
        if node.is_file() and (not other.is_file() or node.read_bytes() != other.read_bytes()):
            return False
    return True


def probe(argv, cwd):
    """Exercise MCP over stdio including a deterministic table, without calling a model."""
    sample = dict(dataset="xiamen", measure="island_pop", start=2010, end=2025)
    messages = [
        dict(id=1, method="initialize", params=dict(
            protocolVersion="2025-11-25", capabilities={}, clientInfo=dict(name="luwen-check", version=VERSION))),
        dict(method="notifications/initialized"),
        dict(id=2, method="tools/list"),
        dict(id=3, method="tools/call", params=dict(name="luwen_batch", arguments=sample)),
    ]
    wire = "".join(json.dumps({"jsonrpc": "2.0", **m}) + "\n" for m in messages)
    responses = {m["id"]: m["result"] for m in map(json.loads, run(argv, cwd, wire).splitlines())}
    tools = {v["name"] for v in responses[2]["tools"]}
    require(responses[1]["serverInfo"]["name"] == "luwen" and
            responses[1]["serverInfo"]["version"] == VERSION and
            {"luwen_batch", "luwen_study", "luwen_wish"} <= tools and len(tools) == 10,
            "未找到完整的鹭问工具。")
    data = responses[3]["structuredContent"]
    rows = data["rows"]
    require(data["row_count"] == len(rows) == 16 and rows[0] == [2010, 187.6, 168.5] and
            rows[-1] == [2025, 208.5, 328.0], "厦门年鉴试查与随包样本不符。")
    return dict(transport="stdio", tools=len(tools), years=[2010, 2025], rows=len(rows),
                table="厦门年鉴 1-4-1 · 常住人口（万人）", columns=data["columns"], last=rows[-1])


def skill_argv(skill):
    return [sys.executable, "-B", "-X", "utf8", str(skill / "scripts/mcp_server.py")]


def native_argv(root, client):
    plugin = root / "plugins/luwen"
    path = "codex-mcp.json" if client == "codex" else ".claude-plugin/plugin.json"
    server = json.loads((plugin / path).read_text(encoding="utf8"))["mcpServers"]["luwen"]
    arguments = [s.replace("${CLAUDE_PLUGIN_ROOT}", str(plugin)) for s in server["args"]]
    exe = shutil.which(server["command"])
    require(exe, "原生插件缺少 Python 启动器，请检查系统 Python 或使用 Skill。")
    return [exe, *arguments], plugin


def executable(client):
    name = client + ".cmd" if client == "codex" and os.name == "nt" else client
    path = shutil.which(name) or shutil.which(client)
    require(path, f"未找到 {client} 命令。可使用 --client skill --skills-dir 指定客户端的技能目录。")
    return path


def native_status(client, exe, root):
    codex = client == "codex"
    raw = json.loads(run([exe, "plugin", "marketplace", "list", "--json"]))
    markets = raw["marketplaces"] if codex else raw
    found = next((m for m in markets if m.get("name") == MARKET), None)
    if not found:
        return "missing"
    existing = found.get("root") if codex else found.get("installLocation") or found.get("path")
    require(existing and Path(existing).is_dir() and Path(existing).samefile(root),
            "客户端已有其他位置的鹭问插件源，已保留。请核对原安装位置，避免重复注册。")
    args = ["plugin", "list", "-m", MARKET, "--json"] if codex else ["plugin", "list", "--json"]
    raw = json.loads(run([exe, *args]))
    plugins = raw["installed"] if codex else raw
    entry = next((p for p in plugins if p.get("pluginId" if codex else "id") == PLUGIN), None)
    if entry is None:
        return "available"
    require(entry.get("enabled") is True, "鹭问在客户端内已被停用，已保留该设置。")
    require(entry.get("version") == VERSION, "客户端已安装不同版本，请先通过客户端检查更新。")
    return "enabled"


def register_native(client, exe, root, status):
    if status == "missing":
        # Register only the verified, permanent local marketplace.
        run([exe, "plugin", "marketplace", "add", "./" if client == "claude" else "."], root)
        status = native_status(client, exe, root)
    if status == "available":
        run([exe, "plugin", "install" if client == "claude" else "add", PLUGIN], root)
        status = native_status(client, exe, root)
    require(status == "enabled", "客户端没有报告鹭问已启用。")
    return "plugin_enabled"


def agy_status(exe, argv):
    # Check a single name. Never print the list or pass credentials through it.
    lines = run([exe, "mcp", "list"]).splitlines()
    matches = [line.strip() for line in lines if re.match(r"^\s*luwen(?:\s|$)", line, re.I)]
    if not matches:
        return False
    expected = " ".join(argv)
    require(len(matches) == 1 and matches[0].split(None, 3) == ["luwen", "stdio", "enabled", expected],
            "AGY 中已有其他配置或已停用的 luwen，已保留。请检查该条目。")
    return True


def destination(client, skills_dir):
    home = Path.home()
    data_root = home / ".local/share/luwen"
    if client in ("codex", "claude"):
        return data_root / client / VERSION / SYSTEM
    if client == "mcp":
        return data_root / "mcp" / VERSION / SKILL
    parents = {
        "agy": home / ".gemini/config/skills",
        "gemini": home / ".gemini/skills",
        "opencode": Path(os.environ.get("XDG_CONFIG_HOME") or home / ".config") / "opencode/skills",
        "skill": skills_dir,
    }
    parent = parents[client]
    require(parent is not None and parent.expanduser().is_absolute(),
            "请用 --skills-dir 指定客户端实际读取的技能目录（绝对路径）。")
    return parent.expanduser() / SKILL


def install(args):
    client = args.client
    require(sys.version_info >= (3, 12), "请使用 Python 3.12 或更高版本。")
    require(not args.skills_dir or client == "skill", "--skills-dir 只用于通用 Skill。")
    target = destination(client, args.skills_dir)
    native = client in ("codex", "claude")
    kind = "agent" if native else "skill"
    exe = executable(client) if native or client == "agy" else None
    require(not any(linked(part) for part in (target, target.parent)), "目标是链接目录，未写入。")
    status = native_status(client, exe, target) if native else None
    configured = agy_status(exe, skill_argv(target)) if client == "agy" else False
    raw = get_package(kind, args.archive)
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".luwen-setup-", dir=target.parent) as tmp:
        stage = Path(tmp) / "payload"
        rel = unpack(raw, kind, stage)
        if target.exists():
            require(identical(stage, target), "目标已有不同内容。未改动原文件，请先核对已有版本。")
            state = "reused"
        else:
            # Confirm that the packaged service starts before installing it.
            if native:
                probe(*native_argv(stage, client))
            else:
                probe(skill_argv(stage), stage)
            require(not linked(target) and not target.exists(), "目标已变化，请重新检查。")
            stage.rename(target)
            state = "installed"
    skill = target / rel
    argv = skill_argv(skill)
    evidence = probe(*native_argv(target, client)) if native else probe(argv, skill)
    result = dict(version=VERSION, client=client, files=state, directory=str(target), check=evidence)
    if native:
        result["client_status"] = register_native(client, exe, target, status)
    elif client == "agy":
        if not configured:
            run([exe, "mcp", "add", "luwen", "--", *argv])
            require(agy_status(exe, argv), "AGY 尚未列出鹭问，请检查 MCP 配置。")
        result["client_status"] = "skill_installed_mcp_registered"
    elif client == "mcp":
        result["client_status"] = "needs_registration"
        result["mcpServers"] = {"luwen": {"command": argv[0], "args": argv[1:]}}
    else:
        result["client_status"] = "skill_installed"
    return result


def main():
    parser = argparse.ArgumentParser(description="安装鹭问并试查厦门人口数据。")
    parser.add_argument("--client", required=True,
                        choices=("codex", "claude", "agy", "gemini", "opencode", "skill", "mcp"))
    parser.add_argument("--skills-dir", type=Path, help="客户端已支持的技能父目录，仅用于 skill")
    parser.add_argument("--archive", type=Path, help="可选，使用已下载的同版本 ZIP")
    args = parser.parse_args()
    try:
        print(json.dumps(install(args), ensure_ascii=False, indent=2))
    except SetupError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    except (OSError, KeyError, TypeError, ValueError, IndexError, zipfile.BadZipFile,
            subprocess.SubprocessError) as exc:
        print(f"安装或验收未完成（{type(exc).__name__}）。请检查客户端版本、Python 和目录权限。", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
