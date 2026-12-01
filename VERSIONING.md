# 版本与发布管理

遵循阿里巴巴 [Git 标签命名](https://github.com/alibaba/f2e-spec/blob/master/docs/engineering/git.zh.md#标签命名tag-naming)引用的 [语义化版本规范](https://semver.org/lang/zh-CN/)。官方规约要求 Git 版本标签遵守 SemVer，正式标签位于 main，推荐以 v 开头；其中明确把四段 Git 标签列为不规范示例。**四段数字仅用于本项目开发安装包的核查编号，不作为 Git 版本标签。**

## 正式版与开发版

| 场景 | 显示 / 安装版本 | Git 标签 / Release |
| --- | --- | --- |
| main 正式发布 | `X.Y.Z`，如 `1.2.0` | `v1.2.0`，Release 标题为「拾词 WordTrail v1.2.0」 |
| dev / 任务分支核查包 | `X.Y.Z.N`，如 `1.1.1.6` | 不创建四段 Git 标签；包名加 `preview` |
| 约定的候选发布 | 安装包按开发渠道编号 | 如需标签用 `v1.2.0-rc.1` 等标准 SemVer 预发布形式 |

Release 主标题不带「· 构建 …」等开发信息。正文说明新增功能、修复、升级方法、验证与限制；如需区分历史安装包，可在正文列出其实际版本。

`package.json.version` 始终是三段。`wordtrail.channel` 为 `development` 时，`scripts/version.mjs` 将其与 `buildNumber` 拼成四段安装版本；为 `release` 时，安装版本直接使用前三段。发布分支显式设置 `release`，合入 main 后，再通过同步 PR 回 dev 恢复 `development` 并安排下一轮编号。版本变化不等于获得正式发版授权。

## 编号与升级

- 开发中交付有内容变化的核查包，只递增第四段，如 `1.1.1.5 → 1.1.1.6`；不是每次提交都改编号。
- 正式发布遵循变更性质：兼容修复提高 patch，新增兼容功能提高 minor，不兼容变化提高 major。多项功能可组成一次发布。
- 第四段按数字递增，9 后为 10，不拼接日期、不补前导零。各段为 0–65535，开发构建号为 1–65535。
- **从已有四段预览升级到三段正式版时，前三段必须提高**，例如 `1.1.1.6 → 1.2.0`，避免浏览器把同一基线的三段版本视为降级。发布时按最终范围选定 patch / minor / major。
- 相同源码原样重建可沿用编号；有变化的新核查包使用新编号。已发布的标签和同名安装包不可替换。

## 当前状态

- 当前正式版本为 **v1.2.0**，安装版本 **1.2.0**，渠道 release。PR #7（语法）、#8（浮窗）、#9（朗读与例句）经 dev 集成，通过 release/1.2.0 发布到 main。
- 历史 v1.1.1 安装包仍为 **1.1.1.3**，保留原标签、文件名、内容及校验值。1.1.1.4–1.1.1.6 预览包保留。
- 后续开发通过同步 PR 在 dev 恢复 development 渠道，核查版本从 **1.2.0.1** 开始；四段不创建正式 Git 标签。
- 每轮开发写入 CHANGELOG 的 Unreleased。README 顶部说明任务分支用途和状态，Release 正文与最终代码、CHANGELOG 保持一致。
- 本地包示例：`wordtrail-chrome-edge-1.2.0.1-preview.zip`。开发渠道使用 `npm run package -- --label preview`；正式发布先在发布分支设置三段新版本与 release 渠道，再执行 `npm run package`。

## 发版流程

1. 汇总已验证范围，按 SemVer 确定三段版本，并检查高于已有安装 / 预览版本。
2. 根据用户明确发版指令创建 release 分支，更新版本、渠道、CHANGELOG 和说明。
3. 运行适当测试、构建和实际 ZIP 启动验收，确认旧词本和备份兼容。
4. 发布 PR 合入 main 后，创建 `vX.Y.Z` 标签及相应三段版本安装包，记录校验值。Release 标题使用正式三段版本。
5. 同步回 dev，恢复开发渠道及下一轮核查编号。合入 dev 或创建普通 PR 不自动触发正式发版。
