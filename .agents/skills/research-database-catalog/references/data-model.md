# 鹭问取数指南

解压后将完整的 `research-database-catalog` 文件夹放进客户端的技能目录，或直接进入该文件夹使用 Python 3.12。脚本不依赖第三方包。无需单独安装数据库或后台服务。

## MCP 配置

支持 stdio 的客户端可按下面的 JSON 设置。把 `/absolute/path` 换成实际目录，Windows 路径可用正斜杠。命令指向 Python 3.12，Windows 也可把 `command` 改为 `py` 并在 `args` 最前加 `"-3.12"`。

```json
{
  "mcpServers": {
    "luwen": {
      "command": "python",
      "args": ["-X", "utf8", "/absolute/path/research-database-catalog/scripts/mcp_server.py"]
    }
  }
}
```

Codex 的 TOML 配置可写成下面两行参数加一个表名。

```toml
[mcp_servers.luwen]
command = "python"
args = ["-X", "utf8", "/absolute/path/research-database-catalog/scripts/mcp_server.py"]
```

| 工具 | 用法 |
|---|---|
| `luwen_study` | 按变量核对定制方案、目录和可计算数据，返回候选、样本、缺失与覆盖情况。可接续网页导出 |
| `luwen_wish` | 传入 `query`，从研究问题找证据、公开统计或需要补充的材料 |
| `luwen_sources`、`luwen_source` | 按关键词查来源、按 `id` 查馆方入口和访问条件 |
| `luwen_tools` | 按 `query` 和 `kind` 查 MCP、API、SDK、CLI、Skill 或导出工具。`include_archived` 可查看旧记录 |
| `luwen_datasets` | 列出数据集、厦门指标和可用分组 |
| `luwen_indicators`、`luwen_countries` | 按中英文查世界银行代码 |
| `luwen_batch` | 读取指定数据集。`row_count` 为总行数，`next_offset` 为空时结束，否则用它更新 `offset`。每页最多 500 行 |
| `luwen_changes` | 查看校方目录相对上一版的变化 |

在网页结果中点「导出 → 复制批量调用参数」，即可复用所选指标和时间范围。下例会读取两项世界发展指标，缺失值保留为 null。

```json
{"dataset":"world","countries":["CHN","JPN"],"indicators":["SP.DYN.LE00.IN","SP.DYN.TFRT.IN"],"start":1990,"end":2024}
```

MCP 默认只读离线数据。若要使用世界银行在线接口，在服务启动参数末尾增加 `--allow-world-bank`，同时在该次调用中增加 `"live":true`。只传入选定的地区和指标代码、年份及分页信息。实时查询一次最多 40 个经济体、10 项指标。订阅库需要单独取得访问和批量许可。

## 接续研究

在网页点「交给 Agent → 下载方案 JSON」。将文件附给已启用鹭问的客户端，说「复核这份方案，按可用来源试取，给我数据和结论」。也可以直接提交新问题。宿主模型负责设计、解读和按需调用已授权的外部工具。鹭问的 `luwen_study` 只读随包数据。

将文件的 `plan` 和 `public_only` 作为同名参数传给 `luwen_study`。`connected_tools` 只接收宿主当前可用的工具名称，`exclude` 用于排除指定来源。输出中的 `routes` 为候选，`host_matches` 只表明名称相近。`evidence.status` 表示试取结果，值为 `observed`、`partial`、`unavailable` 或 `not_requested`。`complete_rows` 统计目标列同时有效的行数。对于多地区比较应复核共同年份。有数据时，可将返回的 `plan.request` 直接传给 `luwen_batch`。

每项变量必填 `name` 和 `measure`。其余字段可省略。

| 字段 | 用法 |
|---|---|
| `terms` | 最多 4 个原始列名、同义词或检索词。只写当前变量 |
| `databases` | 最多 3 个候选库名，不含 URL。未收录且仍待查证的库名会作为 `unverified_names` 返回。启用公开筛选或排除清单时不返回目录外线索 |
| `source` | 当前选中的目录 ID。可选项的列名需分别核对 |
| `mode` | `lookup` 查表、`calculate` 取原始值后计算、`collect` 计划采集、`manual` 用户已明确选择自行采集 |
| `role` | `x`、`y`、`control`、`group`、`mediator`、`moderator`、`instrument`、`id` 或 `indicator` |

不使用客户端也能复算。以下命令在新的 `checked-study` 目录写入方案、核验记录及可用数据表。

```sh
python scripts/study.py "鹭问-研究方案.json" --out checked-study
```

## 数据集与出处

| dataset | 可选参数与范围 |
|---|---|
| `world` | [世界银行 WDI](https://datacatalog.worldbank.org/search/dataset/0037712/world-development-indicators)，217 个经济体和世界汇总，35 项指标，1960–2025 年。`countries` 和 `indicators` 可取 `["ALL"]`，全部经济体不含世界汇总 WLD。根据指标和地区存在缺年 |
| `xiamen` | [厦门经济特区年鉴](https://tjj.xm.gov.cn/tjnj/publish/2026/2026.htm)及[统计公报](https://tjj.xm.gov.cn/tjzl/ndgb/)。`measure` 选择指标，`compare` 配对同频表的首项。`pop` 为分区常住人口，`island_pop` 为岛内外汇总。月表仅覆盖 2025 年。游客量按各年公告值列示，比较基数有调整 |
| `weather` | [NOAA GHCN-Daily](https://www.ncei.noaa.gov/products/land-based-station/global-historical-climatology-network-daily)，厦门站 CHM00059134。`mode` 可用 avg、mm、warm、hot、wet。`threshold` 控制日均气温、最高气温或日降水的阈值。仅统计完整年，2013 年起日均温测量方式改变 |
| `sea` | [PSMSL 727](https://psmsl.org/data/obtaining/stations/727.php)，厦门站相对当地基准的年均海平面，1954–2003 年，保留插补标记 |
| `student` | [Cortez, P. (2008). Student Performance. UCI](https://doi.org/10.24432/C5TG7T)，葡萄牙两所中学。`course` 取 mat 或 por，`feature` 取 studytime、absences、traveltime、internet 或 goout。成绩满分 20，计入零分，两门课不可合并人数 |
| `planet` | [NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu/docs/acknowledge.html)，按发现年份、方法统计 |
| `museum` | [MoMA](https://github.com/MuseumofModernArt/collection)，按入藏年份和类别统计，排除缺入藏日期的作品 |

世界银行与 UCI 数据按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 节选、翻译、分组和计算。MoMA 馆藏元数据为 CC0。其他资料保留各自出处和使用条件。软件许可仅适用于代码。

## Python API 与本机文件

从技能根目录执行。`export` 使用新文件名，避免覆盖已有文件。

```python
import sys
sys.path.insert(0, "scripts")
from public_data import query_data, export

data = query_data(dataset="xiamen", measure="island_pop", start=2010, end=2025)
print(data["columns"], data["rows"][-1])
export(data, "population.json")
```

```sh
python scripts/catalog.py tools --kind API --limit 20
python scripts/catalog.py tools --archived --limit 200
python scripts/catalog.py headers --file data.csv
python scripts/catalog.py paper --file abstract.txt
python scripts/catalog.py batch xiamen --measure temp --compare rain --start 2025 --out monthly.csv
python scripts/catalog.py batch world --countries CHN,JPN --indicators SP.DYN.LE00.IN --start 1990 --end 2024 --out life.csv
python scripts/catalog.py audit-csv life.csv --required ISO3 年份 SP.DYN.LE00.IN --key ISO3 年份 --date-column 年份 --date-format %Y --entity ISO3 --frequency year --balanced
```

`headers` 仅读取 CSV 首行。`audit-csv` 可检查缺失、重复键、时间范围和面板缺期。`find`、`show` 和 `build-sqlite` 保留旧版参数。自备项目清单只能通过本地旧版命令的 `--data-dir` 使用，公开包不包含个人项目。
