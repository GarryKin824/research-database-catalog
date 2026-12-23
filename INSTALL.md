# 鹭问安装指南

这份指南供能操作终端的 AI 使用。用户要求安装鹭问时，请直接识别当前客户端、安装、试查，并用用户的语言报告结果。只安装到当前客户端，使用当前用户权限，不索要密钥，不读写其他工具的凭据。纯聊天环境无法操作本机时，提供[手动下载入口](https://github.com/GarryKin824/research-database-catalog#手动下载)。

## 1. 选择一种方式

按当前会话的宿主选择一行。不要根据电脑上装了哪些命令给所有客户端批量安装。

| 当前环境 | 安装参数 | 安装内容 |
|---|---|---|
| Codex | `--client codex` | 原生插件，含 Skill 和 MCP |
| Claude Code | `--client claude` | 原生插件，含 Skill 和 MCP |
| Antigravity / AGY | `--client agy` | 安装 Skill 并用 `agy mcp add` 注册工具 |
| Gemini CLI | `--client gemini` | 用户级 Skill |
| OpenCode | `--client opencode` | 用户级 Skill |
| 其他支持 Skill 的客户端 | `--client skill --skills-dir "绝对路径"` | 用客户端实际读取的技能父目录替换占位文字 |
| 仅支持本地 MCP 的客户端 | `--client mcp` | 安装服务，还需在第 3 步注册 |

原生插件需要对应客户端的 CLI 支持 `plugin` 命令。对应命令不可用但支持 Skill 时，可走通用 Skill 方式。先确认技能目录，遇到已有安装冲突或已停用的条目时保留原设置。

## 2. 下载并安装 v2.5.0

使用新的临时目录。安装器只依赖 Python 3.12+ 标准库。先检查解释器。Windows 原生插件用 `py -3.12`，macOS / Linux 原生插件用 `python3`。缺少依赖时在已有权限内补齐，优先使用用户环境。不要提权或更改系统默认解释器。仅有其他名称的 Python 3.12+ 启动器时，用其持久路径运行安装器并选 Skill 或通用 MCP。

下载[固定版本的安装器](https://github.com/GarryKin824/research-database-catalog/blob/v2.5.0/scripts/install.py)并校验。哈希不符立即停止。将下方的 `CLIENT_ARGS` 替换为上表选中的整组参数，执行对应系统的一组命令。

**Windows PowerShell**

```powershell
$ErrorActionPreference = 'Stop'
curl.exe -fsSL --proto '=https' --proto-redir '=https' "https://raw.githubusercontent.com/GarryKin824/research-database-catalog/v2.5.0/scripts/install.py" -o install.py
if ($LASTEXITCODE -ne 0) { throw '下载失败' }
if ((Get-FileHash -Algorithm SHA256 -LiteralPath .\install.py).Hash -ne '3764a374a168e7ffa0d4beab3cbecbf8eb9f4ba095dd954fc6d99f773c012046') { throw '安装器校验失败' }
py -3.12 -X utf8 .\install.py CLIENT_ARGS
```

**macOS / Linux**

```sh
curl -fsSL --proto '=https' --proto-redir '=https' 'https://raw.githubusercontent.com/GarryKin824/research-database-catalog/v2.5.0/scripts/install.py' -o install.py &&
python3 -c "import hashlib, pathlib, sys; sys.exit(hashlib.sha256(pathlib.Path('install.py').read_bytes()).hexdigest() != '3764a374a168e7ffa0d4beab3cbecbf8eb9f4ba095dd954fc6d99f773c012046')" &&
python3 -X utf8 ./install.py CLIENT_ARGS
```

安装器会校验安装包，在持久目录安装，并用随包的《厦门统计年鉴》做一次离线试查。已安装相同内容时复用原目录。保留返回的 `directory`，只清理本次新建的临时目录。

如果脚本下载失败，可从[同一标签](https://github.com/GarryKin824/research-database-catalog/raw/refs/tags/v2.5.0/scripts/install.py)重试，仍须校验。安装包下载失败时，按所选方式获取[原生插件包](https://github.com/GarryKin824/research-database-catalog/raw/refs/tags/v2.5.0/docs/luwen-agent.zip)或[其余方式使用的通用包](https://github.com/GarryKin824/research-database-catalog/raw/refs/tags/v2.5.0/docs/luwen-skill.zip)，追加 `--archive "下载的 ZIP 路径"` 重试。

## 3. 确认结果

1. 检查退出码和返回的 JSON。`check.tools` 应为 10，`check.rows` 应为 16，覆盖 2010 至 2025 年。`check.last` 是 2025 年的岛内、岛外常住人口，单位为万人。引用实际返回值。
2. `plugin_enabled` 表示客户端已启用插件。`skill_installed_mcp_registered` 表示技能已安装、MCP 已注册。`skill_installed` 只表示技能已写入。若返回 `needs_registration`，请用当前客户端支持的命令注册输出的 `mcpServers.luwen` 所指向的本地服务，保留其他设置，再查工具列表。无法注册时指出还差哪一步。
3. 当前会话可以调用工具时，用 `luwen_batch` 传入 `{"dataset":"xiamen","measure":"island_pop","start":2010,"end":2025}` 确认数据。只有 Skill 时，可在返回的技能目录运行 `python3 -X utf8 scripts/catalog.py batch xiamen --measure island_pop --start 2010 --end 2025`，Windows 使用 `py -3.12 -X utf8`。
4. 简短告知用户安装到了哪里、试查结果、是否需要新开会话。客户端尚未加载时明确区分本地自测与会话接通。不要把日志、配置内容或密钥贴进对话。

安装完成后，用户可以直接问「2010 到 2025 年，厦门岛内和岛外哪里的常住人口增长更快？给我原表和能复算的数据。」
