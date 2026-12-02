# 周报写作层（第三阶段）

后续第四阶段已经实现综合分析、人审记录与本地发布，当前操作见 [REPORT_PUBLICATION.md](REPORT_PUBLICATION.md)。本文保留第三阶段的接口与验收记录。

当前实现：重验 Fact Pack 与研究包 → 按更新指标及政策板块分任务 → OpenRouter 结构化写作 → 确定性引用检查 → 独立模型语义审查 → 私有本地 Markdown 草稿。正式发布仍关闭。前端、数据库 schema、数据版本和历史周报不变，无新增依赖。

## 本地运行

先完成 [数据准备](REPORT_AUTOMATION.md) 与 [研究验证](REPORT_RESEARCH.md)。研究必须是完整通过校验的真实研究包；写作器重新检查原始证据与来源，不能通过修改 `research-validation.json` 绕过门槛。

```sh
npm run report:write -- --run var/report-runs/<data-run-id> --research var/research-runs/<validated-research-id>
```

复用根目录 `.env` / 环境变量中的 `OPENROUTER_API_KEY` 和 `OPENROUTER_MODEL`。`--model` 可以覆盖模型，`--attempt retry-name` 显式创建新尝试；`--output` 默认 `var/writing-runs/`。不会默认选用付费模型；运行上述命令会调用所配置的 OpenRouter 模型并可能产生费用。没有密钥或模型则拒绝执行。密钥不进入请求存档、JSON、Markdown 或前端。

模型必须支持严格 JSON Schema。请求采用 `temperature: 0`、`provider.require_parameters: true`、`response_format.json_schema`，禁用工具，不允许模型自行搜索；适配器不跟随重定向、不自动重试。配置依据 [OpenRouter structured outputs](https://openrouter.ai/docs/guides/features/structured-outputs)。模型不支持 schema、超时、输出截断、响应过大、JSON 错误均失败。模型更换无需修改写作模板。

## 上下文与数值

`writingTasks()` 确定性选取全部有变更的、已建立 baseline 的美国序列，核对月度更新候选无遗漏；每个指标一个任务，另有 Fed、ECB/BOJ、重要新闻任务。新增历史覆盖不冒充当周更新。初始化没有可确认更新时，仅生成限制说明。

每项任务最多 60KB，请求最多 120KB，响应最多 1MB，单次超时 90 秒；超过则明确失败，不能静默删掉指标或证据。大规模修订、过多讲话仍需后续更细的分块。没有把第二阶段完整 `writing-inputs.json` 原样送入模型。

事实注册表保留原始 Fact Pack 对象，生成内容绑定的引用 ID。模型只能写 `{{fact:<id>}}`，代码展开为完整的「指标｜期间｜数值｜单位｜比较类型」标签。观测、修订、新期、缺失和 MoM/YoY/WoW/bp 均由代码控制。正文不允许直接输入阿拉伯数字、全角数字、百分号、HTML、Markdown 或 URL。所有近期观测与变更都须引用，每个可用比较周期至少引用一个比较；空值明确输出缺失。

政策与新闻任务不接收美国数值注册表，当前只写定性政策分析及已验证来源引用，不能照抄研究材料的宏观数字。草稿附带确定性事实清单，原始单位不自行换算。

数字正则不是完整的语义证明，中文数词、反向解释和不当因果仍需独立模型审查与人工复核。模型审查分别检查比较、趋势限制、因果支持、证据忠实度、量化依据及是否只有数字罗列；任一不通过或审查不可用则不输出草稿。正式文件、当前讲话及入选新闻证据必须引用，跨板块重复 eventId 被阻止；同一现实事件使用不同 ID 的情况仍需人工审查。

## 产物、缓存与恢复

每个写作 run 保存 `tasks.json`、`sections.json`、`reviews.json`、`validation.json`、`metadata.json`。只有确定性检查和语义审查都通过才生成 `draft.md`，包含网站现有中文 frontmatter 与 `draft: true`、dataReleaseId/dataCutoff，但只存于 `var/writing-runs/<hash>/`，不复制到内容目录。

每次模型调用在 `calls/<hash>/` 保存请求、响应和完整性 hash；发起请求前创建锁及请求记录。模型输出/错误不会覆盖之前尝试，失败缓存也不自动重试。相同输入、模型、attempt、Prompt 与代码复用缓存；JSON 规范化避免属性顺序引起重复付费。temperature 为零不保证提供商完全确定性，复现主要依赖保存的响应。

并发相同请求拒绝重复调用。若进程被强杀留下 `.lock`，先确认原进程结束、核查提供商调用记录，再决定是否移走该锁或用新 attempt；未知状态不会自动重发。缓存损坏应报错调查，不应手工修改 hash 来复用。模型已响应但落盘前崩溃仍存在无法恢复的外部调用窗口，不能声称端到端 exactly-once。

所有 run 均 `publishAllowed:false`。`passed` 仅表示当前写作验证通过，不等于已人审或可发布。缺少真实历史 baseline 的初始化 run 永远不能视为正常周报。

## 已实现与边界

代码：`reporting/writing.mjs`、`reporting/writing-run.mjs`、`scripts/write-report.mjs`；Prompt 采用独立 `reporting/prompts/v2/` 与 hash manifest，原 v1 保持不变；存储只增加固定 `draft.md` 文件名支持。测试共享的研究 fixture 明确为合成数据，绝不用于真实研究或正式报告。

本阶段未执行真实模型调用：目前仓库没有完整通过验证的真实研究包。测试使用合成证据和可控的模型响应，验证成功、语义拒绝、缓存重放、并发锁、损坏、截断和错误，不宣称真实模型写作质量或上线效果。

下一阶段：完成真实研究包与首篇模型写作验收；增加跨指标综合与板块去重审稿、真正的 takeaways、人工审核记录绑定，再实现可恢复的本地发布与 baseline 自动登记。当前逐指标分析还不等于完整的跨指标叙事，frontmatter 的 takeaways 明确保留待复核状态；英文翻译尚未生成。GitHub 调度、发布、commit、push、deploy 均未执行。

## 本次验证

- `npm test`：107 项通过（本阶段新增 12 项写作测试）。
- `npm run test:api`：37 项通过。
- `ASTRO_TELEMETRY_DISABLED=1 npm run check`：0 errors / 0 warnings / 0 hints。
- `ASTRO_TELEMETRY_DISABLED=1 npm run build`：数据准备/校验通过，构建 28 页。
- `check-chart-routes.mjs`、`check-i18n-routes.mjs`：通过。
- 真实 Fact Pack 配合未完成研究包的 CLI 检查：退出 1，报告 `Research revalidation failed; writing blocked`，未调用模型。
- 合成数据完整写作/审查/渲染及缓存重跑通过；这不是实际模型质量或真实研究完整性的证明。
