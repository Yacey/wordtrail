# WordTrail 仓库协作要求

- Git 提交说明以 `CONTRIBUTING.md`、`commitlint.config.cjs` 和官方 `commitlint-config-ali` 为准。新增提交只能使用 `feat`、`fix`、`docs`、`style`、`test`、`refactor`、`chore`、`revert`。
- 版本与发布以 `VERSIONING.md` 为准：正式 Git 标签、Release 标题及后续 main 安装版本使用三段 SemVer；dev / 任务分支核查包使用四段数字，仅作开发编号，不创建四段 Git 标签。历史 v1.1.1 安装包 1.1.1.3 不重写，当前正式版本为 v1.2.0，安装版本为 1.2.0；dev 核查基线为 1.2.0.1（development）。发布渠道由 `wordtrail.channel` 控制；发布时前三段必须高于已交付预览，避免降级。更新 `CHANGELOG.md`，编号变化不等于获准正式发布。
- `main` 是稳定发布分支，`dev` 是开发集成分支。日常任务从最新 `dev` 创建 `feature/*`、`fix/*`、`docs/*`、`refactor/*`、`test/*` 或 `chore/*` 分支，通过 PR 合回 `dev`。不要直接向这两个长期分支提交代码。
- `feature/*` 分支中的新功能提交使用 `feat` 类型。一个任务分支处理一个目的；保留不属于当前任务的修改，不重写已发布的历史。
- 每次新建任务分支，在 README 顶部简述当前分支名称、用途、计划改进和完成状态。范围变化时同步更新，合入长期分支时明确已集成及后续验收状态。
- 每次创建 GitHub Release，主标题仅使用正式三段版本，发布正文列出新增功能、修复问题、实际安装版本、升级步骤及必要的兼容性或已知限制，并与 CHANGELOG 保持一致；不得只写版本号或沿用旧说明。
- 已发布版本的紧急修复从 `main` 创建 `hotfix/*`，验证后合入 `main` 并同步到 `dev`。发布 PR、正式标签和新安装包发布需要用户明确发版指令。
- 首次在当前工作副本开发时执行 `npm run setup:git`。提交前检查暂存改动；根据改动运行必要验证。业务改动运行 `npm test`、`npm run build`、`npm run check`，浏览器操作变化按需运行相应真实浏览器测试。Git 规则变动运行 `npm run test:git`。
- 交付 PR 时写清触发问题、最终行为、测试证据和实际限制。不得上传凭据、个人阅读数据、浏览器资料目录或 `node_modules`、`dist`、`output`、`releases` 生成目录。
