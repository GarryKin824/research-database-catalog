# Research Database Catalog · 研究数据库目录

给 Codex、Google Antigravity（AGY）和其他兼容 Agent Skills 的工具使用的研究查库助手。按研究要求寻找数据源，核对馆方列明的资源、字段和时间范围，再检查有权限取得的样本。

公开快照包括厦门大学图书馆 **284 条**资源目录记录（中文 137 条、外文 147 条），以及公开来源和通用取数示例。条目以官网详情 URL 或原发布方页面作为出处。 [厦门大学知识资源港数据库导航](https://library.xmu.edu.cn/sjklb_sjkdh.jsp?urltype=tree.TreeTempUrl&wbtreeid=5231)

## 在 Codex 或 AGY 中使用

打开此仓库作为工作区即可发现自带的 Skill。也可把整个 `.agents/skills/research-database-catalog/` 文件夹复制到其他项目同名位置。Codex 用 `$research-database-catalog` 调用，AGY 可用 `/research-database-catalog`，或在对话中说明任务。 [Codex Skills](https://developers.openai.com/codex/skills/) · [Antigravity Skills](https://antigravity.google/docs/skills/) · [Agent Skills 规范](https://agentskills.io/specification)

> 用 research-database-catalog 查找沪深上市公司公告和日换手率的来源。逐项列出馆方证据、首选与备选，以及需要用账号和样本验证的字段。

## 本地命令

需要 Python 3.10 或更新版本的标准库。Windows 可以使用 `py`。输出为 UTF-8 JSON。

```sh
python .agents/skills/research-database-catalog/scripts/catalog.py projects
python .agents/skills/research-database-catalog/scripts/catalog.py find "换手率"
python .agents/skills/research-database-catalog/scripts/catalog.py show 13542762
python .agents/skills/research-database-catalog/scripts/catalog.py build-sqlite research-catalog.sqlite3
```

个人版研究数据可以保存在仓库外。用 `--data-dir` 指向包含 `catalog.jsonl`、`external_sources.jsonl`、`research_projects.json`、`research_matches.jsonl` 和 `public_checks.jsonl` 的兼容目录。

```powershell
py .agents/skills/research-database-catalog/scripts/catalog.py --data-dir "path/to/private-catalog/data" find "股权质押"
```

公开版的馆方目录状态、研究适用性、登录和导出实测分别记录。校园账号访问按校方与供应商授权范围执行。 [馆方数字资源使用管理办法](https://library.xmu.edu.cn/zy/dzzy/glbf.htm)

## 可选取数工具

公开目录额外收录对应 284 条馆藏的工具调查。用 `find` 看工具概况，用 `show` 或 `plan` 查看链接、用途、批量能力、所需权限和小样本核验方法。例：`show 13542762` 会列出 CSMAR 的可选 MCP 路线；同一条馆藏仍可直接通过原官网入口访问。

该索引只提供说明。查库和 CSV 审计继续离线运行，不依赖这些工具，也不会替用户安装或连接。调查日期及未实测状态随条目返回；馆藏订购和接口权限需要分别确认。没有可选工具的数据库仍可正常查找。

## 来源和授权

原创代码与文档采用 MIT 许可证。目录数据保留公开资源名称、索引字段、官方链接和事实摘要。所链接平台、产品、原始文献及订购数据仍适用其各自条款。本项目由社区独立维护。
