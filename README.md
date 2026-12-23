# 鹭问

输入一个研究想法，得到可执行的研究方案。鹭问逐项匹配来源，用能取得的原表试算，再根据实际覆盖范围调整做法。没有合适数据时，保留待采集项和替代方案。

## 一句话安装

复制下面这句话，发给能操作终端的 AI。

```text
请按 https://raw.githubusercontent.com/GarryKin824/research-database-catalog/main/INSTALL.md 在当前环境安装鹭问，配置好后试查一次数据。
```

[查看安装指南](INSTALL.md) · 使用当前客户端的模型。安装和试查均无需 API 密钥。

## 手动下载

| 你平时在哪里做研究 | 下载 | 怎么用 |
|---|---|---|
| Chrome、Edge 或南强智枢 | [浏览器扩展](https://github.com/GarryKin824/research-database-catalog/raw/refs/heads/main/docs/luwen-extension.zip) | 解压后在扩展管理页加载，支持右键选中文字 |
| Codex、Claude Code | [原生插件](https://github.com/GarryKin824/research-database-catalog/raw/refs/heads/main/docs/luwen-agent.zip) | 使用客户端的模型，按[安装说明](scripts/PLUGIN.md)接入 |
| 其他支持 Skill 或 MCP 的 AI 工具 | [通用接入包](https://github.com/GarryKin824/research-database-catalog/raw/refs/heads/main/docs/luwen-skill.zip) | 解压后导入技能或[配置工具](.agents/skills/research-database-catalog/references/data-model.md) |
| 只想先看一眼 | [单文件网页版 ZIP](https://github.com/GarryKin824/research-database-catalog/raw/refs/heads/main/docs/luwen-web.zip) | 解压后双击 index.html，公开数据计算无需密钥 |

## 试一遍

打开 `docs/index.html`，输入「2010 到 2025 年，厦门岛内和岛外哪里的常住人口增长更快？」。可查看[年鉴原表](https://tjj.xm.gov.cn/tjnj/publish/2026/HTML/1-4-1.html)、切换年份、下载数据。接入模型后，也可追问「只看 2015 年以后，再检查分区口径」。点「交给 Agent」下载 JSON，可在另一个客户端继续核验。

## 网页使用自己的模型

点「接入 AI」，选择服务商、模型，输入个人密钥，点「启用模型」。可选南强智枢、DeepSeek、通义千问、OpenAI、Claude、Gemini 或自管的 OpenAI 兼容 HTTPS 接口。模型 ID 以账户实际可用列表为准。测试连接发一次短请求，每次研究最多发两次。服务费用或额度由所选账户承担。

### 厦门大学学生

[南强智枢](https://token.xmu.edu.cn/) 需要校园网或学校 VPN。统一身份登录后，进入「控制台 → API 密钥 → 创建新 API 密钥」。有密钥可直接使用。鹭问已填好接口，同一把密钥可以切换云端 DeepSeek 和校内 GLM。模型信息以[校方模型列表](https://token.xmu.edu.cn/models)和[校园通知](https://mp.weixin.qq.com/s/xIbKz2usV4sErRhMUFKehg)为准。

推荐使用浏览器扩展接入南强智枢。校方接口对普通网页的跨域预检要求鉴权，网页可能连不上。下载并解压扩展，在 Chrome 或 Edge 的扩展管理页打开开发者模式，加载包含 `manifest.json` 的文件夹。点鹭问图标，在「接入 AI」中选南强智枢，粘贴密钥即可。

扩展声明右键菜单、存储和 `https://token.xmu.edu.cn/*` 的访问权限。没有网页内容脚本。选中文字后，右键「用鹭问研究所选内容」会先在扩展页面离线查找。发送给模型需要用户主动发起研究。

### 资料与密钥

默认只在当前页面检索、计算。接入模型后，请求由浏览器直接发往所选服务，包含问题、上版方案、可用指标与公开资料摘要。选择云端模型时由对应云端服务处理。模型服务的数据保留方式由其条款决定。导入 CSV 或 TSV 表格的分析留在当前页面。不要把敏感材料粘贴到提问框。

接入一次后可以连续提问。默认刷新即清除密钥。HTTPS 网页和浏览器扩展可以选择「记住此设备」，下次打开同一浏览器配置下的同一站点或扩展时自动接入。恢复连接本身不会调用模型。点「断开并忘记」删除已保存的连接。下载到本机的 HTML 单文件仅支持本页使用。

选择记住时，浏览器使用 Web Crypto 和 IndexedDB 保存加密的连接配置与不可导出的密钥。同一浏览器配置中的使用者和同源脚本仍可使用该连接。共用电脑上请保持此项关闭。建议使用短期、限额凭据。导出的方案包含问题、变量和取数条件，分享前请检查内容。

## 在 AI 工具里使用

把页首的安装指令发给当前 AI，它会选择对应的安装方式。Codex、Claude Code 可用原生插件，AGY 可同时接入 Skill 和 MCP，Gemini CLI、OpenCode 可直接安装 Skill。安装后用客户端已有的模型设计和修改研究。原生插件提供 Skill 和 10 个只读 MCP 工具。可从新问题开始，也可以附上网页导出的方案，要求「核对范围，试取数据，告诉我能验证到哪一步」。

如果客户端支持 Skill，可导入通用包中的 `research-database-catalog` 文件夹。只用 Python 或 MCP 时，进入 `.agents/skills/research-database-catalog`，参见[配置与取数指南](.agents/skills/research-database-catalog/references/data-model.md)。取数脚本使用 Python 3.12 标准库。

截至 2026 年 12 月 23 日，目录含 [厦门大学图书馆](https://library.xmu.edu.cn/sjklb_sjkdh.jsp?urltype=tree.TreeTempUrl&wbtreeid=5231) 284 个条目和 119 个外部来源。馆方目录、机构权限与第三方取数工具单独标注。名称或编号变化不等同于停订。鹭问是独立项目，与厦门大学及图书馆无隶属关系。

## 构建与验证

在源码目录运行以下命令。Windows 可将 `python` 换成 `py -3.12 -X utf8`。默认构建使用内置数据，不访问网络。

```sh
python scripts/build_release.py build/release
python web/build.py --extension build/extension
python .agents/skills/research-database-catalog/scripts/catalog.py fields
python .agents/skills/research-database-catalog/scripts/catalog.py wish "厦门岛内和岛外，哪里的人口增长更快？"
```

构建时会另存 `docs/luwen-web.zip`，便于从 GitHub 下载单文件网页。发布目录应为空。静态托管时上传 `build/release` 的全部文件，包含网页、按需加载的数据和三个可下载的压缩包。只需纯静态页和数据时用 `python web/build.py --site build/site`。单文件和扩展内含相同数据。源码自带的 `scripts/prepare_series.py` 和 `scripts/prepare_local.py` 用于从原始公开资料重建统计快照。

运行 `python tests/installation.py` 离线验证安装指南、版本与安装包校验、重复安装和试查。集成测试可另装 MCP Python SDK 1.x 后执行 `python tests/mcp_client.py`。带 `--live` 时会与世界银行官方接口对照。浏览器测试使用 `playwright-core` 和 Chrome for Testing，设置 `CHROME_FOR_TESTING` 为对应程序路径。运行 `node web/tests/install.cjs` 验证复制指令和手动下载，运行 `node web/tests/extension.cjs build/extension build` 验证扩展，运行 `node web/tests/byok.cjs` 验证个人模型、密钥、失败处理和方案导出。后者模拟接口响应，不使用真实密钥。`node web/tests/remember.cjs build/release build/extension build` 验证重启恢复、来源隔离和移除连接。

从已有的 Git 克隆更新独立 Skill 时，Windows 可使用 `./scripts/update-skill.ps1 -Version v2.2.0 -Client codex`。替换为对应客户端名称，或以 `-SkillsDir` 指定客户端的技能目录。

程序代码按 MIT 许可分发。数据及引用规则见[取数指南](.agents/skills/research-database-catalog/references/data-model.md)。
