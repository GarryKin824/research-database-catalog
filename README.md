# Research Database Catalog · 研究数据库目录

离线研究查库助手，以通用 [Agent Skills](https://agentskills.io/specification) 格式提供，也可直接在终端运行。按研究需求查找数据源、核对馆藏说明、查看可选取数工具，并检查本地 CSV 样本。

公开快照包括厦门大学图书馆 **284 条**资源目录记录（中文 137 条、外文 147 条），以及公开来源和通用取数示例。条目以官网详情 URL 或原发布方页面作为出处。 [厦门大学知识资源港数据库导航](https://library.xmu.edu.cn/sjklb_sjkdh.jsp?urltype=tree.TreeTempUrl&wbtreeid=5231)

## 客户端兼容性

从仓库目录启动客户端，或把整个 `.agents/skills/research-database-catalog/` 复制到客户端的 Skill 目录。保留 `SKILL.md`、`scripts/`、`assets/` 和 `references/` 一起移动；查库脚本从同一文件夹读取内置快照。

| 客户端 | 项目级目录 | 用户级默认目录 | 更新脚本的 `-Client` |
| --- | --- | --- | --- |
| [Codex](https://developers.openai.com/codex/skills/) | `.agents/skills/` | `~/.agents/skills/` | `codex` |
| [Google Antigravity（AGY）](https://antigravity.google/docs/skills/) | `.agents/skills/` | `~/.gemini/config/skills/` | `agy` |
| [Gemini CLI](https://geminicli.com/docs/cli/skills/) | `.agents/skills/` | `~/.gemini/skills/` | `gemini` |
| [OpenCode](https://opencode.ai/docs/skills/) | `.agents/skills/` | `~/.config/opencode/skills/`（遵循 `XDG_CONFIG_HOME`） | `opencode` |
| [Kimi Code CLI](https://moonshotai.github.io/kimi-cli/en/customization/skills.html) | `.agents/skills/` | `~/.kimi/skills/` | `kimi` |
| [Claude Code](https://code.claude.com/docs/en/skills) | `.claude/skills/` | `~/.claude/skills/` | `claude` |
| [CodeBuddy CLI](https://www.codebuddy.ai/docs/cli/skills) | `.codebuddy/skills/` | `~/.codebuddy/skills/` | `codebuddy` |

目录依据各客户端的官方说明。表中列的是推荐安装位置；使用自定义目录时，以客户端实际配置为准。没有原生 Skill 支持的客户端，也可以读取 `SKILL.md` 并调用下方的 Python 命令。

> 用 research-database-catalog 查找世界银行的发展指标。列出官方入口、可用频率和需要核实的字段。

## 安装或更新到指定版本

更新器需要 Git 和 PowerShell（Windows PowerShell 5.1，或 Windows、macOS、Linux 上的 PowerShell 7）。先获取最新版仓库；已有克隆可在仓库根目录执行 `git pull --ff-only`：

```sh
git clone https://github.com/GarryKin824/research-database-catalog.git
cd research-database-catalog
```

在 PowerShell 中运行。以下命令均以 v1.1.0 为例；将版本号换成所需的发布标签。

```powershell
# 更新 Antigravity 的用户级副本，也可把 agy 换成上表中的其他客户端
./scripts/update-skill.ps1 -Version v1.1.0 -Client agy

# 更新指定项目的 Claude Code 副本（项目文件夹须已存在）
./scripts/update-skill.ps1 -Version v1.1.0 -Client claude -ProjectRoot /path/to/project

# 使用其他客户端时，指定它实际扫描的 skills 父目录
./scripts/update-skill.ps1 -Version v1.1.0 -SkillsDir /path/to/skills -WhatIf
```

`-WhatIf` 预览目标路径，移除后执行。可选 `-ExpectedCommit <40位提交哈希>` 核对标签。脚本更新目标目录下的这一个 Skill，显示安装位置及旧版备份路径，不会安装可选取数工具。回退时，把新版移出客户端扫描范围，再把备份移回原位置并恢复目录名 `research-database-catalog`。

旧命令 `./scripts/update-agy-skill.ps1 -Version v1.1.0` 仍可使用。更新后新开客户端会话；若同时装了同名项目级与用户级副本，请确认会话加载的是你刚更新的位置。

## 本地命令

需要 Python 3.10 或更新版本的标准库。Windows 可以使用 `py`。输出为 UTF-8 JSON。

```sh
python .agents/skills/research-database-catalog/scripts/catalog.py projects
python .agents/skills/research-database-catalog/scripts/catalog.py find "World Bank"
python .agents/skills/research-database-catalog/scripts/catalog.py show ext-world-bank-wdi
python .agents/skills/research-database-catalog/scripts/catalog.py build-sqlite research-catalog.sqlite3
```

个人版研究数据可以保存在仓库外。用 `--data-dir` 指向包含 `catalog.jsonl`、`external_sources.jsonl`、`research_projects.json`、`research_matches.jsonl` 和 `public_checks.jsonl` 的兼容目录。

```powershell
py .agents/skills/research-database-catalog/scripts/catalog.py --data-dir "path/to/private-catalog/data" find "World Bank"
```

公开版的馆方目录状态、研究适用性、登录和导出实测分别记录。校园账号访问按校方与供应商授权范围执行。 [馆方数字资源使用管理办法](https://library.xmu.edu.cn/zy/dzzy/glbf.htm)

## 可选取数工具

公开目录额外收录对应 284 条馆藏的工具调查。用 `find` 看工具概况，用 `show` 或 `plan` 查看链接、用途、批量能力、所需权限和小样本核验方法。同一条馆藏仍可直接通过原官网入口访问。

该索引只提供说明。查库和 CSV 审计继续离线运行，不依赖这些工具，也不会替用户安装或连接。调查日期及未实测状态随条目返回；馆藏订购和接口权限需要分别确认。没有可选工具的数据库仍可正常查找。

## 来源和授权

原创代码与文档采用 MIT 许可证。目录数据保留公开资源名称、索引字段、官方链接和事实摘要。所链接平台、产品、原始文献及订购数据仍适用其各自条款。本项目由社区独立维护。
