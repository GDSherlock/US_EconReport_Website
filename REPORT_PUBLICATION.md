# 综合写作、人工审核与本地发布（第四阶段）

当前链路：已验证研究 → 分节写作与审查 → 综合判断 / 摘要 / takeaways / 后续观察 → 报告级语义审查 → 人工审核记录 → 本地 Markdown 与 baseline。发布不执行 Git 操作、部署或数据库更新。

已知历史缺口可由 `reporting/publication-holds.json` 持久阻断报告日期；CLI 和底层发布均在写入之前检查，人工批准不能覆盖 hold。2026-09-29 已按用户要求阻断。其他窗口的 readiness run 全链路绑定仍待完成，不能把这项日期阻断等同于通用数据准备门槛。详见 [REPORT_DATA_PREPARATION.md](REPORT_DATA_PREPARATION.md)。

## 综合与报告级审查

`report:write` 默认使用不可变 Prompt bundle `reporting/prompts/v3/`。保留 v1 和 v2，不覆盖之前的运行。v3 在分节写作通过后增加两次独立调用：`write-synthesis`、`review-report`。

综合稿的每条判断绑定 `sectionIds`、`factIds`、`evidenceIds`；引用必须已经进入被引用的原段落。多个美国指标有更新时，综合分析必须引用不同指标。逐指标段落仍保留全部更新，摘要可以突出其中的重要信号。报告级审查检查跨指标支持、因果与趋势限制、现实事件重复、takeaways 依据、覆盖完整性和量化依据；任何失败均保留中间产物但不输出 draft。

这仍是机器可验证的引用关系加模型语义判断，不是对因果的数学证明。不同名称的同一现实事件由报告级审查和人工审核识别；同 ID 跨板块重复则由确定性代码阻止。

综合输入最多 85KB、模型请求最多 120KB。超限拒绝，不丢弃指标；更大规模还需要显式多级综合。结构贡献只有现有事实支持时才能写，不在本层凭空计算。来源、比较周期、数值和单位沿用 Fact Pack。确定性检查也拦截 Unicode 数字及常见中文比例、百分点等量化写法；更隐晦的无依据数字仍由语义和人工审查处理。

v3 额外保存 `synthesis-task.json`、`synthesis.json`、`report-review.json`；metadata 对全部产物保存 hash。完整草稿使用网站现有 frontmatter，takeaways 已由有引用依据的判断生成。旧 v2 草稿缺少综合审查，不能直接进入发布，需要用 v3 新跑。

## 人工审核

先生成默认不批准的审核模板，三个输入必须属于同一完整链路：

```sh
npm run report:review-plan -- --run var/report-runs/<data-id> --research var/research-runs/<research-id> --writing var/writing-runs/<writing-id>
```

打开对应 writing run 的 `draft.md`，核查原数据、来源和语义。将 `human-review-template.json` 复制到自己的审核文件，在真实审核之后填入 reviewer、精确 UTC reviewedAt、decision 和检查结果，保留所有内容 hash。不能由模型或自动化代填批准结果。

审核项包含 numbers、periodsAndUnits、sourcesAndDates、monthlyCoverage、crossIndicatorAnalysis、causalAndTrendClaims、duplicates、takeaways、publication。批准时必须全部为 true；任一未完成就保持 rejected。记录拒绝也可以保存，且不会发布。

```sh
npm run report:review -- --run <data-run> --research <research-run> --writing <writing-run> --input /path/human-review.json
```

记录保存到 `var/human-review-runs/<hash>/`。审核绑定 data/research/writing run、草稿 hash、发布稿 hash、报告日期。日期不能在 cutoff 之前或未来。草稿或发布内容改变，旧批准不能复用，需要重新生成并审核。

这是本地操作者的审核声明和审计记录，不提供身份认证或数字签名。请勿把姓名字段或打勾本身当成可信的第三方身份认证。系统不会自动批准；本次验证中的审核人均明确标注为合成测试。

## 本地发布与 baseline

真实人工批准后：

```sh
npm run report:publish -- --run <data-run> --research <research-run> --writing <writing-run> --human-review var/human-review-runs/<review-id>
```

发布入口会从原始 immutable release 重算 Fact Pack、重验 Research、重建写作任务、重验分节/综合/模型审查及产物 hash，并复现草稿与发布稿。网站和命令共用 `src/lib/report-schema.mjs`，`src/content.config.ts` 引用同一 schema。

只允许 `since_published_report` 模式；初始化 run 无法批准为正常周报。检查当前最新正式报告仍是输入 baseline 对应的那一期，报告内容和 baseline 未改变，不允许覆盖或插入旧报告。通过后生成新 `src/content/reports/YYYY-MM-DD.md`，`draft:false`，锁定 dataReleaseId/dataCutoff；不改变旧报告、首页结构或数据 release。

baseline 默认写入 `reporting/baselines/YYYY-MM-DD.json`，包含发布稿实际 bytes 的 hash、release hash、cutoff、全部 series version。下一次 `report:prepare` 自动选取最新正式报告和此 baseline，不需要手填上一周截止日期。

中文稿直接适配现有网站。英文翻译仍需后续流程；网站已有缺译页机制，本阶段不生成假英文稿。图表路由检查已改为读取实际正式报告和最新报告日期，按各期图表声明检查首页、历史页及曲线日期；缺译英文页必须明确显示 pending。可用 `--reports-root` 在临时目录验收。本阶段未构建或浏览验收真实的新报告页。

## 中断恢复与不可变性

`var/publication-runs/intents/<hash>/` 先保存不可变发布意图、报告内容、baseline、审核记录。执行顺序：

1. 排他锁、核查现有文件及最新报告。
2. 保存完整发布意图。
3. 原子写入 baseline，不覆盖已有不一致内容。
4. 通过完整临时文件与 hard link 原子安装新 Markdown，不覆盖现有文件。
5. 在 `completed/<hash>/` 保存完成收据。

baseline 先于正文，避免正式报告存在而下一期无 baseline。第三步后中断会留下尚未被正式报告引用的 baseline；重跑可继续。第四步后中断可核对原 bytes 并补齐收据。相同完整输入重跑返回 already_published；不创建新 release，也不修改旧正文。现有报告或 baseline 冲突均拒绝，不能自动覆盖。

进程被强杀时 `.report-publish.lock` 可能保留；确认原进程已停止，并检查 intent、报告、baseline 和收据后，再由操作者移除锁重跑。失败不会自动删除已安装的文件。目录内应是普通文件，文件系统需支持 hard link；路径权限/磁盘/文件系统错误如实返回。该流程提供可恢复的有序写入，不声称跨文件的单次数据库事务。

可通过 `--data-root`、`--reports-root`、`--baselines-root`、`--journal-root` 和 `--output` 使用临时目录验收。默认数据、内容和 baseline 路径复用既有命令。

## 当前真实数据的限制

现有历史报告没有真实的正文全量 baseline，已有初始化 Fact Pack 不能用来确认本周新增发布。仓库也还没有完整通过验证的真实研究包及人工批准。当前没有向真实 `src/content/reports/` 安装新报告，也没有调用模型写作或付费模型；不能把合成测试产物当成真实报告。

本阶段额外核对具体 Fed 政策文件与官员讲话入口，并通过已有捕获器保存公开页面。该工作是部分研究发现，不等于完整名单/逐人搜索、ECB/BOJ、新闻事件池和本周研究全部完成。PDF 等未支持材料必须保留为失败，不能拿空正文或入口链接冒充完整政策证据。

缺失的初始 baseline 可以从下一篇确实使用了固定完整数据版本、经过人审的新正式报告登记（`npm run report:baseline -- --report YYYY-MM-DD`）。也可在用户明确指定历史数据库 edition 时建立带来源说明的事后重建 baseline，详见 [REPORT_AUTOMATION.md](REPORT_AUTOMATION.md)。重建不代表原始发布快照，其限制随 Fact Pack 进入写作输入。不能任意把当前 release 回填到旧报告、把图表 pin 当正文 baseline，或把初始化变更清单称为当周更新。

## 本次验证结果

- `npm test`：123 项通过，本阶段新增 16 项综合/发布/动态路由测试。
- `npm run test:api`：37 项通过。
- `ASTRO_TELEMETRY_DISABLED=1 npm run check`：0 errors / 0 warnings / 0 hints。
- `ASTRO_TELEMETRY_DISABLED=1 npm run build`：数据校验与 28 页构建通过。
- `check-chart-routes.mjs`、`check-i18n-routes.mjs`：通过。
- 临时目录端到端：完整 v3 写作与模型审查（合成响应）、人审绑定（合成审核）、本地发布、自动 baseline、下一期读取与缓存重跑通过；初始化、人审拒绝、正文/基线冲突、审核后修改及中断恢复均有覆盖。
- 真实不完整研究包在 review-plan 入口退出 1，未生成批准或触发模型。
- 真实 capture：六个 Fed HTML 来源 HTTP 200；发布会 PDF HTTP 406，BOJ 请求无 HTTP 响应。失败与部分研究证据均保存，没有把它们当成研究完成。
- 抓取审计：`var/research-runs/ae289e0c8187fc8427432381e11e0298b4855a231dee6267d17d50fe20007663/`。
- 部分证据与缺口：`var/research-runs/4013d543569230e2278efc3498ae43985c13df56b7443934cbe20e74f9d497ff/`；此目录的 stage 是 research_discovery，不能交给写作器。
- 未调用真实模型、未修改历史报告或宏观快照、未在真实内容目录发布、未 commit / push / deploy。新报告的真实浏览器和部署验收仍待首篇获批内容后执行。
