# 变量核对

`luwen_study` 的 `routes` 与方案变量顺序一致。每项包含 `field_check`。查看 `table`、`code`、`join`、`note` 和 `proof`。返回中的链接来自资料目录和代码本。订阅权限、数据下载、实际可分析样本分别核实。

| 状态 | 依据与操作 |
|---|---|
| schema | 字段定义可核对。实际样本中的缺失情况仍需检查 |
| derived | 从原列计算或按设计生成。按给定方法处理单位和匹配键 |
| observed | 所示范围内存在记录。确认分母、时间粒度和筛选条件 |
| partial | 有缺失或时间范围不完整。按实际期间及缺失情况调整 |
| proxy | 仅作代理。解释测量差异，保留原目标变量 |
| gap | 年份、对象、定义或快照不支持该范围。查原库其他版本 |
| filtered | 受公开筛选或用户排除限制 |
| unchecked | 只有候选来源，尚未取得足够的列级证据 |

## 读数

- 世界银行指标按经济体和年份统计非空值。`joint_years` 仅包含输入经济体和原始指标都有效的年份。计算年差要求连续两年有值，首年不补零。
- [OECD PISA 2022 学生代码本](https://webfs.oecd.org/pisa2022/CY08MSP_CODEBOOK_27thJune24.xlsx) 的 `CY08MSP_STU_QQQ` 表列出字段与 CNT 频数。人数按代码本计，不等于回归有效样本。按当期代码本核对特殊缺失值和参与经济体编码。
- [NASA 系外行星档案](https://exoplanetarchive.ipac.caltech.edu/docs/API_PS_columns.html) 按发现年份和发现方法统计。PS 只取默认解。轨道周期仅统计正的点值，限值另列。其他参数是非空数。质量指标应结合来源列判断。多项筛选下需重新计算共同样本。
- [MoMA](https://github.com/MuseumofModernArt/collection) 按入藏年份记录作品数。作者标识拆分后与作者表连接。Gender 计数要求所有署名 ID 的性别记录均非空，binary 限全体作者的标注均为 female 或 male。其他标注和未知情况单列。
- 遥感影像按产品、波段、时间粒度和缩放系数核对。场景目录存在记录时，仍须核实目标区域内的有效像元。年度土地覆盖图用于季节分析时，只能当代理。
- 日表、事件表和区间代理分别报告。按源表核实日期范围与单位，不将不同来源的非空记录数相加。已匹配字段也须按研究要求核对有效期间。

## 匹配规则与原始列

[匹配规则](../assets/routing.json) 按测量口径和原始列寻找来源，问题背景用于限定范围。网页和 MCP 使用同一份目录与字段依据。无字段证据时保留来源候选。查找原件后自行编码的指标，例如史料图像中的版面面积，不应声称存在可下载的数值列。

| 资料 | 核对方式 |
|---|---|
| [NHANES 2017–2018 人口表](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/DEMO_J.htm)与[体测表](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/BMX_J.htm) | 同一周期按 SEQN 合并。区分[听诊法 BPXSY1](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/BPX_J.htm)和[电子示波法 BPXOSY1](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/BPXO_J.htm)，明确采用的体检权重和抽样设计 |
| [IBTrACS](https://www.ncei.noaa.gov/products/international-best-track-archive) 与 [OISST](https://www.ncei.noaa.gov/products/optimum-interpolation-sst) | 按风暴 ID、时次与位置查路径。核对风速单位、报告机构和平均时长。海温按格点和日期提取，计算前后差需另定义窗口 |
| [GHCN-Daily](https://www.ncei.noaa.gov/pub/data/ghcn/daily/readme.txt) | 站号与日期共同标识观测。按下载格式检查降水、最高温和最低温的缩放、质量标记和缺测码 |
| [OpenAlex](https://help.openalex.org/data/works/attributes/) 与[大都会博物馆](https://metmuseum.github.io/) | 论文按作品标识去重，记录引用快照日期。藏品按 objectID 对齐，区分创作年代与入藏日期 |
| [Materials Project](https://docs.materialsproject.org/downloading-data/using-the-api/querying-data) | 按 material_id 关联材料和计算属性。用 origins 追溯属性的计算任务。化学式相同的不同晶型分开处理 |
| [CSMAR](https://data.csmar.com/) 与[中证指数](https://www.csindex.com.cn/) | 指数交易表 IDX_Idxtrd 的 Indexcd、Idxtrd01、Idxtrd05 对应指数代码、交易日和收盘点位。收益由相邻点位计算。更换终端后重新核对字段 |
| [CME FedWatch](https://www.cmegroup.com/markets/interest-rates/cme-fedwatch-tool)、[美国财政部](https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve)与[中国外汇交易中心](https://www.chinamoney.com.cn/chinese/homefxrrm/) | 期货隐含概率与已经生效的利率分别处理。[固定期限收益率](https://fred.stlouisfed.org/series/DGS10)不等于指定时刻成交价。区分在岸收盘价、[中间价](https://www.chinamoney.com.cn/chinese/bkccpr/)和[纽约午间报价](https://fred.stlouisfed.org/series/DEXCHUS) |

## 重建计数

代码本说明保存在 `assets/field_evidence.json`，按列的统计量在 `assets/sample_counts.json`。脚本仅用于维护项目仓库。使用 Python 3.12，重建下列工作簿需要 openpyxl。插件运行时只依赖标准库。

在 [NASA TAP](https://exoplanetarchive.ipac.caltech.edu/docs/TAP/usingTAP.html) 导出 PS 与 PSCompPars 两张表，后者不加默认解条件。

```sql
SELECT pl_name,disc_year,discoverymethod,pl_orbper,pl_orbperlim,disc_facility,
       disc_telescope,disc_instrument,st_mass,sy_vmag,sy_dist,pl_rade,pl_bmasse,pl_bmassprov
FROM ps WHERE default_flag=1
```

从 MoMA 仓库下载 Artworks.csv 和 Artists.csv。在同一目录放入下列公开文件。检查来源和日期后运行命令，将 YYYY-MM-DD 换成核对日。更新归档须同步核对代码本、表名和测试。

| 本地文件名 | 原始资料 |
|---|---|
| DFEDTARU.csv、SP500.csv、VIXCLS.csv | FRED 的 [DFEDTARU](https://fred.stlouisfed.org/series/DFEDTARU)、[SP500](https://fred.stlouisfed.org/series/SP500)、[VIXCLS](https://fred.stlouisfed.org/series/VIXCLS) |
| vix-h.csv | [Cboe 历史日表](https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv) |
| sf.xlsx、usmpd.xlsx | 旧金山联储的[政策意外数据](https://www.frbsf.org/research-and-insights/data-and-indicators/monetary-policy-surprises/)和[事件数据库](https://www.frbsf.org/research-and-insights/data-and-indicators/us-monetary-policy-event-study-database/) |
| port.zip | [Kenneth French 12 行业日表](https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/12_Industry_Portfolios_daily_CSV.zip) |

```sh
python scripts/prepare_coverage.py --ps ps.csv --composite pscomppars.csv --works Artworks.csv --artists Artists.csv --date YYYY-MM-DD --market .
```
