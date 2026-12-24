# 鹭问

输入一个研究想法，得到可执行的研究方案。鹭问逐项匹配来源，用能取得的原表试算，再根据实际覆盖范围调整做法。没有合适数据时，保留待采集项和替代方案。

「数据库导航」默认展示厦大馆藏。输入关键词可以同时检索馆藏和外部来源。研究方案按变量匹配来源，收藏和批量取数也保留外部来源。

在网页或扩展中先看第 1 步，再按变量查看测量口径和数据库。点击库名打开数据入口，用「选库」指定来源，或改为自行采集。「按库合并」把同一数据库里要取的变量列在一起。候选来源仍需核对年份、字段和访问权限。

[打开鹭问网页版](https://luwen.unitedape.chatgpt.site/) · 查公开数据无需密钥。设计方案和连续追问使用你自己的模型。厦大学生可用 [Windows 免安装版或手机配对](#厦门大学学生)接入南强智枢。

## 一句话安装

复制下面这句话，发给能操作终端的 AI。

```text
请按 https://raw.githubusercontent.com/GarryKin824/research-database-catalog/main/INSTALL.md 在当前环境安装鹭问，配置好后试查一次数据。
```

[查看安装指南](INSTALL.md) · 使用当前客户端的模型。安装和试查均无需 API 密钥。

## 手动下载

| 你平时在哪里做研究 | 下载 | 怎么用 |
|---|---|---|
| 使用南强智枢 | [Windows 免安装版](https://github.com/GarryKin824/research-database-catalog/raw/refs/heads/main/docs/luwen-windows.zip) | 解压后打开 `Luwen.exe`，也可配对同一网络下的手机 |
| Chrome 或 Edge | [浏览器扩展](https://github.com/GarryKin824/research-database-catalog/raw/refs/heads/main/docs/luwen-extension.zip) | 解压后在扩展管理页加载，支持右键选中文字 |
| Codex、Claude Code | [原生插件](https://github.com/GarryKin824/research-database-catalog/raw/refs/heads/main/docs/luwen-agent.zip) | 使用客户端的模型，按[安装说明](scripts/PLUGIN.md)接入 |
| 其他支持 Skill 或 MCP 的 AI 工具 | [通用接入包](https://github.com/GarryKin824/research-database-catalog/raw/refs/heads/main/docs/luwen-skill.zip) | 解压后导入技能或[配置工具](.agents/skills/research-database-catalog/references/data-model.md) |
| 只想先看一眼 | [单文件网页版 ZIP](https://github.com/GarryKin824/research-database-catalog/raw/refs/heads/main/docs/luwen-web.zip) | 解压后双击 index.html，公开数据计算无需密钥 |

## 试一遍

打开 `docs/index.html`，输入「2010 到 2025 年，厦门岛内和岛外哪里的常住人口增长更快？」。可查看[年鉴原表](https://tjj.xm.gov.cn/tjnj/publish/2026/HTML/1-4-1.html)、切换年份、下载数据。接入模型后，也可追问「只看 2015 年以后，再检查分区口径」。点「交给 Agent」下载 JSON，可在另一个客户端继续核验。

## 核实变量能不能用

网页版、浏览器扩展和原生插件使用[同一份变量匹配规则](.agents/skills/research-database-catalog/assets/routing.json)。比如研究气旋经过后的海温，路径和风速可先查 IBTrACS，逐日海温查 OISST。两张表需要按时间与坐标匹配，再计算过境前后的温差。

匹配时优先看每个变量怎么测、用什么原始列，再核对地区、时期、人群与访问要求。模型可以补充候选库名。目录外的建议只保留文字线索，来源和权限仍待核实。切换到其他库时，原库的列名不会跟着迁移。

点开变量下的依据，可以看到原表、原始列、匹配键和覆盖范围。「已核字段」表示列名或定义有依据。「已定位资料」与「需从原文提取」用于只有原始材料的情况。多个输入只找到一部分时，展开「仍缺依据」查看缺项。计量方式互斥时，先选定口径。切换数据库后，字段、样本和出处一起切换。

在研究结果点「核对我的表」，选择 CSV 或 TSV。已知列按该库的代码本排除特殊缺失码和异常值，其他列与手动改选的列只查非空。表格、列名和计数留在弹窗中。原生插件可在本机用 `study.py 方案.json --sample 样本.csv` 完成相同检查。

已核对的调查表会分别显示单列有效数和按同一受访者合并后的共同有效数。[字段与样本说明](.agents/skills/research-database-catalog/references/field-checks.md)记录适用的调查期和计算口径。公开接口的抽查只描述当时返回的样本。用自己的研究条件重新取数后，再确定可分析人数或行数。

## 网页使用自己的模型

点「接入 AI」，选择服务商，填入个人密钥和模型，点「启用模型」。支持南强智枢、DeepSeek、通义千问、OpenAI、Claude、Gemini 和自定义 OpenAI 兼容 HTTPS 接口。

- **添加多个模型**　点模型名 →「添加模型」。选带「已接入」的连接可沿用密钥，也可以接入另一个账户。点「读取列表」后展开「同时添加其他模型」多选。接口不提供列表时，手动填写模型 ID。
- **切换模型与思考程度**　在提问框或追问框点模型名切换，勾号表示当前模型。点旁边的档位，拖动滑杆或直接选一档，右上角可恢复模型默认。每个模型独立设置。只对已适配的模型显示档位，若网关拒绝参数，可恢复默认重试。
- **继续讨论**　在结果下直接追问。默认「自动」会根据提问决定是否修订。选「只讨论」可先问「为什么比较增幅？」，再选「改方案」说「按刚才的建议，改看 2015 到 2025 年」。新方案会单独保存为一版。在页首切回旧版，可接着那一版继续改。
- **保留成果**　点「对话」定位到最新回复。刷新或另开新问题前，请先导出要保留的方案。导出只包含当前版本，不附对话记录。

每次只使用选中的模型。测试连接和单次讨论各调用一次，设计或修改方案最多调用两次。深度思考通常需要更多时间和词元，使用所选账户的额度。

### 厦门大学学生

[南强智枢](https://token.xmu.edu.cn/) 需要校园网或学校 VPN。统一身份登录后，进入「控制台 → API 密钥 → 创建新 API 密钥」。有密钥可直接使用。鹭问已填好接口，同一把密钥可以切换云端 DeepSeek 和校内 GLM。模型信息以[校方模型列表](https://token.xmu.edu.cn/models)和[校园通知](https://mp.weixin.qq.com/s/xIbKz2usV4sErRhMUFKehg)为准。

普通网页直连南强智枢会受跨域限制。使用自己的密钥和账户额度。

1. **Windows 电脑**　解压免安装版，打开 `Luwen.exe`。在自动打开的本机网页点「接入 AI」，输入密钥，启用模型。程序只监听 `127.0.0.1:19217`。
2. **手机**　手机与电脑连同一个允许设备互通的网络。电脑的模型菜单点「连接手机」，手机相机扫码后用系统浏览器打开。核对两边的六位数字，在电脑上允许连接。请保持电脑程序和网页开启，切换模型后重新配对。手机无需输入密钥。
3. **浏览器扩展**　电脑版 Chrome 和 Edge 按下面的步骤安装一次即可。

### 安装浏览器扩展

1. [下载扩展](https://github.com/GarryKin824/research-database-catalog/raw/refs/heads/main/docs/luwen-extension.zip)，右键点「全部解压」。把解压后的文件夹放到固定位置。
2. 在 Chrome 地址栏粘贴 `chrome://extensions/`，在 Edge 粘贴 `edge://extensions/`，按回车。
3. 开启「开发者模式」，点「加载已解压的扩展程序」（Edge 为「加载解压缩的扩展」）。选择打开就能看到 `manifest.json` 的文件夹。
4. 在自动打开的鹭问扩展页接入模型，粘贴原来的研究问题。网页的密钥和问题不会自动转入扩展。以后点工具栏的「扩展 → 鹭问」即可打开。

手动更新时，把新版解压到原文件夹并覆盖旧文件，在扩展管理页找到鹭问，点「重新加载」，再打开扩展。

手机独立使用南强智枢需要校方开放网页直连或在获准的校内 HTTPS 站点运行[校内版](campus/README.md)。

扩展声明右键菜单、存储和 `https://token.xmu.edu.cn/*` 的访问权限。没有网页内容脚本。选中文字后，右键「用鹭问研究所选内容」会先在扩展页面离线查找。发送给模型需要用户主动发起研究。

### 资料与密钥

默认只在当前页面检索、计算。普通网页和扩展直接连接所选模型。免安装版的南强智枢请求由本机程序转发给学校，程序不记录密钥或请求内容。手机配对时鹭问网站只传递加密的连接信息，两分钟后失效。研究内容在两个浏览器之间直传，使用电脑上的模型。模型请求包含问题、当前方案、可用指标、公开资料摘要及部分公开数据行。追问会带上当前版本沿用的最近八轮对话。换模型后首次追问可预览内容，确认后才发送。选择云端模型时由对应云端服务处理。模型服务的数据保留方式由其条款决定。导入 CSV 或 TSV 表格的分析留在当前页面。不要把敏感材料粘贴到提问框。

接入一次后可以连续提问。默认刷新即清除密钥。本机免安装版、HTTPS 网页和浏览器扩展可以选择「记住此设备」，下次打开同一浏览器配置下的同一站点或扩展时自动接入。恢复连接本身不会调用模型。在模型列表点「管理」可以移除单个模型，或进入设置点「断开并忘记」删除整条连接。更新已解压的扩展时，将新版解压到同一目录，再到扩展管理页点「重新加载」。下载到本机的 HTML 单文件仅支持本页使用。

选择记住时，浏览器使用 Web Crypto 和 IndexedDB 保存加密的连接配置与不可导出的密钥。同一浏览器配置中的使用者和同源脚本仍可使用该连接。共用电脑上请保持此项关闭。建议使用短期、限额凭据。导出的方案包含问题、变量和取数条件，分享前请检查内容。

## 在 AI 工具里使用

把页首的安装指令发给当前 AI，它会选择对应的安装方式。Codex、Claude Code 可用原生插件，AGY 可同时接入 Skill 和 MCP，Gemini CLI、OpenCode 可直接安装 Skill。安装后用客户端已有的模型设计和修改研究。原生插件提供 Skill 和 10 个只读 MCP 工具。可从新问题开始，也可以附上网页导出的方案，要求「核对范围，试取数据，告诉我能验证到哪一步」。

如果客户端支持 Skill，可导入通用包中的 `research-database-catalog` 文件夹。只用 Python 或 MCP 时，进入 `.agents/skills/research-database-catalog`，参见[配置与取数指南](.agents/skills/research-database-catalog/references/data-model.md)。取数脚本使用 Python 3.12 标准库。

馆藏快照日期为 2026 年 12 月 23 日。当前基础目录含 [厦门大学图书馆](https://library.xmu.edu.cn/sjklb_sjkdh.jsp?urltype=tree.TreeTempUrl&wbtreeid=5231) 284 个条目和 137 个外部来源。网页、扩展和插件共用同一目录，导出 Markdown 方案时一并保留对应链接。馆方目录、机构权限与第三方取数工具单独标注。名称或编号变化不等同于停订。鹭问是独立项目，与厦门大学及图书馆无隶属关系。

## 构建与验证

在源码目录运行以下命令。Windows 可将 `python` 换成 `py -3.12 -X utf8`。默认构建使用内置数据，不访问网络。

```sh
python scripts/build_release.py build/release
python web/build.py --extension build/extension
python .agents/skills/research-database-catalog/scripts/catalog.py fields
python .agents/skills/research-database-catalog/scripts/catalog.py wish "厦门岛内和岛外，哪里的人口增长更快？"
```

构建时会另存 `docs/luwen-web.zip`，便于从 GitHub 下载单文件网页。发布目录应为空。静态托管时上传 `build/release` 的全部文件，包含网页、按需加载的数据和三个可下载的压缩包。只需纯静态页和数据时用 `python web/build.py --site build/site`。单文件和扩展内含相同数据。源码自带的 `scripts/prepare_series.py` 和 `scripts/prepare_local.py` 用于从原始公开资料重建统计快照。

生成 Windows 免安装版需先安装 Go 1.23 或以上版本，再执行 `python scripts/build_campus.py build/campus`。用于独立静态托管时，将 `luwen-windows.zip` 一并放入发布目录。扫码配对使用官方站点，校内服务器部署方式见[接入说明](campus/README.md)。变量依据和快照重建见[字段核对](.agents/skills/research-database-catalog/references/field-checks.md)。

`python tests/field_evidence.py` 与 `node web/tests/evidence.cjs` 验证错误推荐、年份限制和表内核对。生成免安装版后在 `campus` 下运行 `go test ./...`。在项目根目录运行 `node web/tests/signaling.mjs` 检验一次性配对，`node web/tests/phone.cjs` 用两个浏览器会话验证直连。

运行 `node web/tests/sourcing.cjs` 对照真实浏览器页面与 MCP 的候选顺序、字段依据、公开筛选、自采和跨端接续。`tests/sourcing.json` 使用独立构造的跨学科样例。运行 `python tests/availability.py` 和 `node web/tests/availability.cjs` 检查跨期错码、换库、联合样本数、异常值与移动端交互。两个浏览器对照脚本都接受打包后的 `mcp_server.py` 路径及可选的网页 URL。

运行 `python tests/installation.py` 离线验证安装指南、版本与安装包校验、重复安装和试查。集成测试可另装 MCP Python SDK 1.x 后执行 `python tests/mcp_client.py`。带 `--live` 时会与世界银行官方接口对照。浏览器测试使用 `playwright-core` 和 Chrome for Testing，设置 `CHROME_FOR_TESTING` 为对应程序路径。运行 `node web/tests/install.cjs` 验证复制指令和手动下载，运行 `node web/tests/extension.cjs build/extension build` 验证扩展，运行 `node web/tests/byok.cjs` 验证个人模型、密钥、失败处理和方案导出。运行 `node web/tests/models.cjs` 验证多模型管理、档位和旧版连接升级，运行 `node web/tests/conversation.cjs` 验证连续追问、版本切换及失败恢复。运行 `node web/tests/plan.cjs` 验证变量角色、选库、合并、导出和手机布局。模型测试使用模拟响应，无需真实密钥。`node web/tests/remember.cjs build/release build/extension build` 验证重启恢复、来源隔离和移除连接。

从已有的 Git 克隆更新独立 Skill 时，Windows 可使用 `./scripts/update-skill.ps1 -Version v2.7.0 -Client codex`。替换为对应客户端名称，或以 `-SkillsDir` 指定客户端的技能目录。

程序代码按 MIT 许可分发。数据及引用规则见[取数指南](.agents/skills/research-database-catalog/references/data-model.md)。
