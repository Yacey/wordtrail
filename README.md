# 拾词 · WordTrail

<!-- docs/readme-quickstart：精简用途、功能和使用说明；本次仅更新文档，依次集成 dev、main。 -->

一个用于英语阅读和复习的浏览器插件。在网页或 PDF 中划词收藏，自动记录所在句子与出处，再通过间隔复习巩固记忆。支持 Chrome、Edge 和 Firefox。

## 主要功能

- **划词与悬停取词**：选中单词、短语或句子，也可按住 Alt / Option 悬停取词。
- **带语境收藏**：保存网页标题、链接及原句，PDF 记录文件名与页码。
- **词汇学习**：离线释义、音标、词性、词形、例句与译文、相关词组，以及考研、四六级、雅思等参考标签。
- **翻译与朗读**：可选微软、谷歌等服务，支持整句翻译和英语朗读。
- **句法分析**：本地规则、TextRazor 或 Stanza，帮助查看句子主干与从句。
- **复习与词本管理**：间隔复习、个人笔记、搜索筛选、JSON 导入导出与词本分享、CSV 导出。

## 安装

从 [最新 Release](https://github.com/Yacey/wordtrail/releases/latest) 下载对应安装包，**先解压，源码包 `wordtrail-source` 不能直接安装**。

- **Chrome / Edge（130+）**：下载 `wordtrail-chrome-edge-*.zip`，打开 `chrome://extensions` 或 `edge://extensions`，开启「开发者模式」，点击「加载已解压的扩展程序」，选择含 `manifest.json` 的文件夹。
- **Firefox（142+）**：下载 `wordtrail-firefox-*.zip`，打开 `about:debugging#/runtime/this-firefox`，点击「临时载入附加组件」，选择解压后的 `manifest.json`。目前未签名，重启需重新载入，尚未完成真实 Firefox 操作验证。

## 开始使用

1. 刷新网页，选中英语单词或句子，在浮窗点击「收藏到拾词」。
2. 阅读 PDF 时，从插件打开「PDF 阅读器」，选择有可选中文字的文档后划词。
3. 打开「我的单词本」查看释义、原句和出处，在「今日复习」中按记忆情况反馈。
4. 在「复习与设置」中分别选择翻译、朗读和句法服务；TextRazor、Azure 需自己的服务密钥，Stanza 需先启动 [配套服务](services/stanza/README.md)。

**数据保存在本地，不自动同步。更新或卸载前请导出 JSON 备份；升级时覆盖原加载目录并重新加载，无需卸载。**

详细说明：[使用与验收](docs/验收指南.md) · [朗读服务](docs/朗读服务说明.md) · [隐私与数据](PRIVACY.md) · [开发规约](CONTRIBUTING.md) · [更新记录](CHANGELOG.md)
