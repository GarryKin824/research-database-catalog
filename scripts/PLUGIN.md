# 鹭问 · 原生研究插件

直接告诉 Codex 或 Claude Code 你想研究什么。鹭问把问题拆成可以观察的变量，找到对应资料，核对数据是否真的可用，再根据结果调整方案。插件使用客户端当前的模型，不要求另填网页密钥。

## 交给 AI 安装

将这句话发给能操作终端的 AI。

```text
请按 https://raw.githubusercontent.com/GarryKin824/research-database-catalog/main/INSTALL.md 在当前环境安装鹭问，配置好后试查一次数据。
```

## 手动安装

安装包解压后进入对应目录。Windows 选 `windows`，需要 `py -3.12`。macOS 和 Linux 选 `posix`，需要 `python3` 指向 Python 3.12 或以上版本。脚本使用标准库。

**Codex**　在所选系统目录里执行以下命令，随后打开新会话，选择 `luwen:research`。保留解压目录作为本地插件源。

```sh
codex plugin marketplace add .
codex plugin add luwen@luwen-research
```

**Claude Code**　在所选系统目录启动一次带插件的会话。

```sh
claude --plugin-dir ./plugins/luwen
```

输入 `/luwen:research` 后附上研究问题。若已经进入这个插件的根目录，最后一个路径可以用 `.`。要保留到之后的会话，在对应系统目录运行下面两行，保留解压目录。

```sh
claude plugin marketplace add ./
claude plugin install luwen@luwen-research
```

## 试一遍

> 2010 到 2025 年，厦门岛内和岛外哪里的常住人口增长更快？帮我验证，给出原表和可复算的 CSV。

也可以附上鹭问网页导出的「研究方案 JSON」，要求「复核这份方案，核对变量和年份，试取数据并调整研究方法」。插件会用 `luwen_study` 检查来源、样本和缺失，按需通过 `luwen_batch` 读取完整数据。没有合适的表时，请它给出替代材料和可用的采集表。

## 数据使用

默认 MCP 只读随包的资料和公开统计。客户端模型处理你提交的文字与附件。涉及订阅库的后续取数取决于你的访问权限和客户端已经接入的工具。插件不会导入网页密钥，也不会自动开通外部服务。客户端列出 10 个 `luwen_` 工具即表示本地服务已连接。

## Quick start

Use your current Codex or Claude Code model to design a study, check available evidence and retrieve public data. Install Python 3.12 and follow the commands above from the folder for your platform. Ask a question in ordinary language or attach a LuWen study JSON. The bundled MCP server reads offline snapshots by default. Data access through other connectors relies on your existing permissions.
