# WordTrail 开发与 Git 规约

提交说明采用阿里巴巴官方 [《Git 规约》](https://github.com/alibaba/f2e-spec/blob/master/docs/engineering/git.zh.md)及配套的 [commitlint-config-ali](https://github.com/alibaba/f2e-spec/tree/master/packages/commitlint-config-ali)。仓库固定使用 `commitlint-config-ali@1.3.0`，由 `commitlint.config.cjs` 继承官方规则。

下列 `main + dev + 临时任务分支` 是本项目确定的协作流程；它不表示阿里巴巴规约要求所有项目统一使用 `dev` 或 `feature/*` 命名。

版本号、开发预览和正式标签另按 [版本与发布管理](VERSIONING.md)执行；正式安装版、Release 标题及 Git 标签使用三段 SemVer，dev / 任务分支核查包采用四段数字；不创建四段 Git 标签。细小开发调整递增交付构建号，变更记录到 [CHANGELOG](CHANGELOG.md)，正式发布仍需明确指令。

## 分支与合并方向

| 分支 | 用途 | 从哪里创建 | 合并到哪里 |
| --- | --- | --- | --- |
| `main` | 已验证的稳定发布代码 | 长期保留 | 发布后的修复同步到 `dev` |
| `dev` | 下一版本的开发集成与联调 | 初始从 `main` 创建，长期保留 | 验收后通过发布 PR 合入 `main` |
| `feature/<描述>` | 一个新功能 | 最新 `dev` | `dev` |
| `fix/<描述>` | 日常缺陷修复 | 最新 `dev` | `dev` |
| `docs/<描述>` | 文档调整 | 最新 `dev` | `dev` |
| `refactor/<描述>` | 代码重构 | 最新 `dev` | `dev` |
| `test/<描述>` | 测试改进 | 最新 `dev` | `dev` |
| `chore/<描述>` | 构建、依赖、工程配置 | 最新 `dev` | `dev` |
| `release/<版本号>` | 需要单独稳定验收时的发布准备 | `dev` | `main`，并将调整同步到 `dev` |
| `hotfix/<描述>` | 已发布版本的紧急修复 | 最新 `main` | `main`，并同步到 `dev` |

- 分支名使用小写英文和短横线，可加 Issue 编号，如 `feature/12-auto-translation`、`fix/18-pdf-selection`。
- `feature` 是分支前缀，新增功能的 **提交类型仍写 `feat`**，不能写成 `feature(...)`。
- 日常工作不直接提交到 `main` 或 `dev`；先建立任务分支，完成检查后通过 PR 合入。
- 任务 PR 目标为 `dev`，标题同样采用提交规范。默认以 squash 合并，使用符合规范的最终提交标题；合并后删除临时任务分支。
- 发布 PR 从 `dev` 或 `release/*` 指向 `main`，应保留双方公共历史，可用 merge commit 或快进。不要反复 squash `dev → main`，以免丢失发布分支的共同祖先。
- 发布到 `main`、创建正式版本标签或上传新安装包，需要用户明确发版指令。正式标签使用 `v主版本.次版本.修订版本`，如 `v1.1.0`，并位于 `main`。
- 热修复通过 PR 合入 `main` 后，将对应修复同步到 `dev`；必要时使用 cherry-pick，检查冲突及重复提交，避免覆盖正在开发的内容。
- 本次规约建立前的初始提交保持原历史，从此后的新提交开始执行检查。

## 提交说明

```text
type(scope): description

可选正文：说明改动原因、行为变化或注意事项。

可选页脚，例如 Closes #12 或 BREAKING CHANGE: 兼容性变化说明。
```

`scope` 可选，英文小写。建议按实际模块填写：`capture`、`pdf`、`review`、`storage`、`popup`、`build`、`git`、`deps`。范围不限于这些值。

| type | 含义 | 示例 |
| --- | --- | --- |
| `feat` | 新功能 | `feat(review): 增加每日复习上限` |
| `fix` | 修复缺陷 | `fix(pdf): 修复跨行选词的语境提取` |
| `docs` | 文档变更 | `docs: 补充 Firefox 安装步骤` |
| `style` | 仅代码格式变化 | `style(capture): 统一代码缩进` |
| `test` | 新增或调整测试 | `test(storage): 覆盖重复导入场景` |
| `refactor` | 重构及其他优化 | `refactor(review): 简化复习队列生成` |
| `chore` | 工程配置、依赖、构建等 | `chore(deps): 更新开发依赖` |
| `revert` | 撤销已有提交 | `revert: 撤销自动翻译接入` |

- 标题不超过 100 个字符；正文和页脚每行不超过 100 个字符，标题、正文、页脚之间留一个空行。
- 描述准确、简短，说明实际修改；可以使用中文，英文使用一般现在时和祈使句。标题末尾不加句号。
- `style` 表示格式整理；改变界面样式或用户行为通常使用 `feat` 或 `fix`。
- 严格沿用官方八类，不额外引入 `perf`、`build`、`ci`、`wip` 等提交类型。构建和 CI 配置使用 `chore`；优化依改动性质使用 `refactor` 或 `fix`。
- 每次提交聚焦一个目的，不提交依赖目录、浏览器本地资料、生成的测试数据或任何凭据。

## 分支与 Release 说明

- 新建分支后，在 README 顶部简述分支名称和用途、计划解决的问题、当前完成状态；本次范围改变时及时调整说明。合入 `dev` 后标明已集成，避免让长期分支的 README 看起来仍在旧任务分支中。
- 每次 GitHub Release 主标题仅显示正式三段版本；正文写本版本新增功能、修复问题、实际安装版本、升级步骤和必要的兼容性或已知限制。没有某类变更可省略对应项，不能只写版本号。
- Release 说明以已合入的最终代码和 `CHANGELOG.md` 为准，区分开发预览与正式发布；验证范围与实际测试一致。

## 本地启用检查

需要 Node.js 22.13+ 和 Git。在仓库根目录运行：

```sh
npm ci --ignore-scripts
npm run setup:git
```

`setup:git` 仅将当前仓库的 `core.hooksPath` 设置为 `.githooks`，不修改全局配置。以后执行 `git commit` 时自动校验提交说明；首次克隆或新电脑需要重新启用。如果已有自定义 hooks，安装脚本会保留原配置，可将以下命令接入已有 `commit-msg` hook：

```sh
node node_modules/@commitlint/cli/cli.js --edit "$1"
```

手动检查一条提交说明：

```sh
echo 'feat(review): 增加每日复习上限' | npm run lint:commit
```

检查当前任务分支相对 `origin/dev` 的提交：

```sh
npm run lint:commits
```

该命令只检查目标基线之后的新提交。Git 自动生成的合并说明和 fixup/squash 等临时说明遵循 commitlint 的默认忽略规则，PR 最终合入的标题仍应符合本规范。本地 hook 不等于 GitHub 分支保护，不能替代评审或服务端检查。

## 日常操作

```sh
git switch dev
git pull --ff-only origin dev
git switch -c feature/auto-translation

# 修改代码后
npm test
npm run build
npm run check
git add <本次修改的文件>
git commit -m 'feat(translation): 增加单词自动释义'
git push -u origin feature/auto-translation
```

创建目标为 `dev` 的 PR，描述问题、最终变化和验证结果。等待相关检查及评审完成后合入。回到 `dev` 更新本地代码，再建立下一项任务分支。
