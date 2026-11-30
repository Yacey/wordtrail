# WordTrail 仓库协作要求

- Git 提交说明以 `CONTRIBUTING.md`、`commitlint.config.cjs` 和官方 `commitlint-config-ali` 为准。新增提交只能使用 `feat`、`fix`、`docs`、`style`、`test`、`refactor`、`chore`、`revert`。
- 版本与发布以 `VERSIONING.md` 为准：开发迭代不自动改正式版本号；本轮继续保留 1.1.0。修复、新功能和不兼容变化按 SemVer 分类，在用户明确确认发版范围和目标版本后统一升级，并更新 `CHANGELOG.md`。
- `main` 是稳定发布分支，`dev` 是开发集成分支。日常任务从最新 `dev` 创建 `feature/*`、`fix/*`、`docs/*`、`refactor/*`、`test/*` 或 `chore/*` 分支，通过 PR 合回 `dev`。不要直接向这两个长期分支提交代码。
- `feature/*` 分支中的新功能提交使用 `feat` 类型。一个任务分支处理一个目的；保留不属于当前任务的修改，不重写已发布的历史。
- 已发布版本的紧急修复从 `main` 创建 `hotfix/*`，验证后合入 `main` 并同步到 `dev`。发布 PR、正式标签和新安装包发布需要用户明确发版指令。
- 首次在当前工作副本开发时执行 `npm run setup:git`。提交前检查暂存改动；根据改动运行必要验证。业务改动运行 `npm test`、`npm run build`、`npm run check`，浏览器操作变化按需运行相应真实浏览器测试。Git 规则变动运行 `npm run test:git`。
- 交付 PR 时写清触发问题、最终行为、测试证据和实际限制。不得上传凭据、个人阅读数据、浏览器资料目录或 `node_modules`、`dist`、`output`、`releases` 生成目录。
