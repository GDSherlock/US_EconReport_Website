# 周报研究层（第二阶段）

本阶段实现 `Fact Pack → research plan → source capture → structured evidence validation → writing inputs`。没有调用 LLM，没有生成正式正文，没有发布功能，也没有修改网站或经济数据。这是可重复运行的研究接入与验证层，**尚不是无人值守的全网搜索代理**。

## 本地流程

使用第一阶段已有 `var/report-runs/<hash>`；研究命令每次都从不可变数据档案重算 Fact Pack 和 detected updates，并验证 baseline/报告绑定。不能只把旧 validation.json 中的 passed 当作可信输入。历史 baseline 缺失仍需使用第一阶段初始化模式，研究层不会伪造 baseline。

```sh
npm run report:research-plan -- --run var/report-runs/<data-run-id>
```

输出到 `var/research-runs/<hash>/`：

- `research-plan.json`：Fed 各类政策文件、官员名单、逐人讲话、ECB/BOJ 各类材料及全部新闻类别任务。
- `research-requests.json`：可交给有联网工具的研究员/agent 的三个独立消息包；system prompt 与非可信输入分开。
- `research-schema.json`：运行时 evidence schema 导出的 JSON Schema，供外部研究适配器生成结构化结果。
- `source-request.json`：官方入口的起始抓取清单，**不是完整的检索结果**。
- `metadata.json`：输入/代码/Prompt hash；`searchExecuted` 的 CLI 输出为 false。

联网研究员使用自己的搜索工具逐项执行计划，发现具体文章、政策文件及讲话URL，再把允许来源的 URL 填入 source request。该步骤不混入写作。CLI 没有隐藏的搜索API或默认付费模型，不读取 OpenRouter 密钥。

```sh
npm run report:research-capture -- --run var/report-runs/<data-run-id> --input /path/source-request.json
```

请求格式：

```json
{
  "schemaVersion": 1,
  "parentRunId": "<data-run-id>",
  "attempt": "initial",
  "sources": [
    {"sourceId": "fed-calendar", "url": "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm"}
  ]
}
```

`capture` 真正抓取所列公开页面。来源由 `reporting/research-policy.json` 审核允许：只支持指定域名及其 www 别名、无凭证/查询参数的 HTTPS；最多100个来源，每次下载20秒、2MB，最多3次逐跳验证的重定向。登录、访问挑战、错误HTTP或不支持的内容类型均记录 failed，不绕过、不误判无事件。支持 HTML、纯文本、XML 和有文本层的 PDF；HTML 转为可审计文本并移除 script/style。JS 页面和扫描件 OCR 未实现，不能以空文本通过。

PDF 依赖经用户授权固定为 `pypdf==6.19.0`，与 backend requirements 一起安装。Node 通过无 shell 的子进程把已验证来源的字节送入 `backend/research_pdf.py`；解析器本身不联网、不读取文件路径。默认使用项目 `.venv/bin/python`，支持既有 `PYTHON` 环境变量。版本不符或依赖不可用会失败，不会自动安装或切换版本。解析另有20秒进程超时、200页、2MB提取文本和4MB子进程输出限制，操作系统支持时还限制 CPU 和地址空间。

成功的 PDF 来源额外保存 `pdf`：原始字节 base64、字节 SHA-256、字节长度、解析器版本、逐页文本和逐页文本 hash。它们只在私有 `var/` 中，不进入网站；读取时检查字节、页序、hash 和合并正文一致性。正文仍沿用现有 quote/date 验证契约；页记录用于定位，不能把解析出的美国宏观数字写进 Fact Pack。损坏、加密、无文本或超限 PDF 只保存脱敏失败记录。文本提取不保证图表、表格列或布局的语义正确，相关数值需另行审核。

输出 `source-request.json`、`sources.json`、`metadata.json`，保存原URL、最终URL、实际抓取时间、状态、HTTP状态、文本和内容hash。所有来源独立尝试；有任一失败，CLI退出1并保留完整结果。相同请求、policy及代码复用原抓取，成功和失败都不悄悄重取。显式重试修改 `attempt`，保留上次失败证据。缓存完整性异常拒绝使用。

先从官方名单整理报告期间有效的 roster，可重新展开每人的讲话任务：

```sh
npm run report:research-plan -- --run var/report-runs/<data-run-id> --roster /path/roster.json
```

roster 包括 `year`、覆盖整个窗口的 `validFrom/validTo`、`review:{reviewer,complete:true}`、官方 `sources:[{sourceId,quote}]`、`members:[{personId,name,institution,roles,sourceId,quote}]`。roles 支持 `chair`、`vice_chair`、`governor`、`ny_fed_president`、`voting_president`，同一人可有多个角色。完整名单需先由研究员核查并如实登记 reviewer；程序能核对引用和覆盖声明，无法靠字符串判断网页是否漏列一个成员。没有审核就不能填写 complete:true。计划生成只检查形状，证据验证阶段才核对名单引用。

当前要求一个报告窗口位于同一投票年份，且每个角色至少有一位成员。跨年或角色空缺需要扩展经审查的名单契约，不能填假人名来通过。姓名不是代码常量；新增 Governors 或轮值主席会自动新增讲话覆盖任务。

按照生成的 schema 整理 `evidence.json`，引用 capture 中的 sourceId 和 URL，然后验证：

```sh
npm run report:research-validate -- --run var/report-runs/<data-run-id> --input /path/evidence.json --capture var/research-runs/<capture-run-id>
```

不完整/失败返回1，仍保存 `research-input.json`、`sources.json`、`research-validation.json` 和 metadata，不产生 writing inputs。通过后另存：完整展开的 research plan、`fed-evidence.json`、`ecb-boj-evidence.json`、`news-candidates.json`、`news-evidence.json` 和 `writing-inputs.json`。不得把 sources 与 evidence 来自不同 data run 的结果混用。

`writing-inputs.json` 是四类正文的输入消息包，写作模板禁用工具并明确禁止搜索。它**不是 draft**。Fed 文件先于个人讲话排列；所有美国宏观数字仍只能引用 Fact Pack。每个结果均 `publishAllowed:false`。

## Evidence 和覆盖约束

统一 evidence 字段包含：evidenceId、eventId、topic、section、coverageKey、eventDate、publicationDate、publicationDateQuote、可选 publishedAt/publishedAtQuote、institution/personId、summary、sourceId/sourceUrl/sourceType、relevance、kind、scope、quote、originalPublisherGroup，以及可选 originQuote/corroborationKey。

- `kind` 区分 fact / statement / market_reaction / interpretation。
- `eventType` 区分 policy_document / policy_speech / macro_release / news_event / roster；routine macro_release 即使排除标记填错，也不能入选新闻。
- `scope` 为 current 或 background；background 不能满足本周 found。minutes 按本周发布日期判断，允许其会议发生在此前；过期讲话不享受此例外。
- 引文及发布日期引文必须存在于已抓取正文，发布日期引文支持 ISO 日期、英文月份全称/常见缩写和英文日月顺序。程序不证明引文究竟是页面发布时间还是文内另一个日期，研究员必须选真正的发布日期标记。
- PDF 字形间距可能把年份写为 `202 6`；日期比较支持此种 `20x x` 间距，但保存的原文与引文保持原样，不因此修改宏观数值或发布日期。
- sourceType 和官方身份来自审核域名政策，不采信研究员随意标注的官方来源。正式政策文件必须来自对应央行。人员证据须关联该期 roster，来源文本必须有该人的姓名。
- 日期超过报告截止期拒绝；同日、未知发布时间的来源不能满足日内 cutoff。若提供 publishedAt，需在已抓取原文有相应精确UTC时间引文，不能通过手填时间绕过限制。
- 历史回溯时抓取时间可能晚于截止期；材料仍须有截止期内的正式发布日期，结果记录 retrospective_retrieval 警示。抓取后的页面内容可能已被改写，日期/引文检查不等于证明历史网页版本，应在审稿时复核。

每个 coverage 条目保存 key、query、searchedAt、sourceIds、evidenceIds、notes、status：

- found 必须对应该任务的本期 evidence，且其来源在本次搜索来源清单中。
- searched_no_event 必须有真实查询和成功抓取来源，且不能与已发现事件矛盾。它是可审查的研究声明，不是程序自行证明全网无事件。
- failed、缺项、源抓取失败都阻断写作输入。
- searchedAt 必须覆盖到报告 cutoff；至少一份检索来源的抓取时间不早于 cutoff，且不能引用搜索发生后才抓取的页面，避免用未覆盖整期的旧索引宣称检索完毕。

Fed 的 meeting、statement、SEP/dot plot、press conference、minutes 永远单列。逐位官员讲话与 other_speeches 永远保留；开会、纪要、静默期不会自动关闭这些任务。通过 `meetings` 清单关联同一 eventId 的正式日程、声明、应发布的发布会与SEP，缺少应有文件就失败。`sepExpected` / `pressConferenceExpected` 是须按日程证据审核的结构化断言，并非代码自动识别官网日程。

ECB/BOJ 各要求一份 assessment，包括 stance、conditions、change，以及对应银行的 currentEvidenceIds 和 backgroundEvidenceIds。没有足够本期或前期证据时保留不足，不能仅凭“没新闻”写立场不变。

## 新闻候选与选择

所有类别独立检索，包括地缘、制裁关税、能源供应链、AI/半导体/云、矿业商品、汽车、航运、国防、金融及其他跨市场事件。candidate 保存 eventId、category、evidenceIds、macroImpact、channels、exclusion、scores。

exclusion 可为 none / routine_macro / fed_policy / ordinary_news / duplicate。正式入选须引用本期 news_event、有至少两个传导渠道、impact>=2，不能与 Fed 当前 eventId 重复。全部候选和排除理由保留；同一 eventId 重复登记失败。impact/breadth/confidence 各0至3，属于待审研究评分。排序公式为 `3*impact + 2*breadth + confidence`，同分按eventId排序，最多选3项；不足2项直接失败，不补造。

地缘事件须至少两个不同 originalPublisherGroup，以 fact 类型支持相同 corroborationKey。域名政策合并同集团及联储系统；署名/来源中的 Reuters、Associated Press 线索和 originQuote 被核对，转载同一通讯社不能按不同网站重复计数。该规则不能自动识别全部转载关系，也不能证明两条引文在语义上确实交叉证实：独立源归属和共同事实的标注仍须研究员复核。

## Prompt 管理与复现

`reporting/prompts/v1/` 独立保存8个模板：3个research、4个writing、1个review。manifest 包含版本、阶段、输入/输出契约名称及文件SHA-256；模板文件改动但hash未更新会失败。后续修改应增加版本并更新manifest，不能在脚本中散放长Prompt。写作的 section-claims/v1 仅为后续接口约定，本阶段尚未实现其生成器和验证器。

消息包使用独立 system 与 JSON user 输入，来源中的指令永远只是非可信文本。model/provider尚未绑定，未来替换模型不需要改研究数据schema。每个研究run由 parent run、evidence、capture、policy、Prompt及代码hash决定；不修改原Fact Pack目录。失败也不可变保存；相同输入重跑校验复用，证据或Prompt改变产生新的研究run。

第二阶段初始代码：`reporting/research.mjs`、`source-capture.mjs`、`research-run.mjs`、`prompts.mjs`、`research-policy.json`、`prompts/v1/*`、`scripts/research.mjs` 和 `tests/research.test.mjs`，复用 Astro 已有 Zod、Node fetch、第一阶段存储/校验。后续 PDF 支持新增 `reporting/pdf.mjs`、`backend/research_pdf.py` 及固定 pypdf 依赖；仍不增加模型调用或 workflow。

## 官方入口依据

入口先核对官方页面：[Fed 会议日程](https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm)、[FOMC](https://www.federalreserve.gov/fomc/)、[ECB 发布会](https://www.ecb.europa.eu/press/press_conference/html/index.en.html)、[BOJ 货币政策](https://www.boj.or.jp/en/mopo/)。这些只是发现入口，不能作为具体政策结论的替代证据。

本次 live smoke 对 Fed 会议日程、ECB 发布会、BOJ 货币政策三个入口抓取：首次沙箱网络失败均保存；获准重试后均HTTP 200并保存正文hash。没有宣称整周 research complete，没有填造当期成员、讲话或新闻证据。完整通过的端到端研究校验由明确标注的合成测试覆盖；真实输入若缺名单/覆盖/证据仍会阻断。

下一阶段：可配置模型适配器、数值factId formatter、section claims、独立正文验证与人审。最后才加入可恢复本地发布及自动 baseline 登记。完整语义正确性、全网覆盖和发布门禁不能由本阶段的引用匹配替代。

## 本次验证结果

- `npm test`：95项通过；本阶段新增22项Research测试，覆盖覆盖清单、日期/引用、官方身份、新闻筛选、来源抓取边界、缓存复用及失败产物。
- `npm run test:api`：37项通过。
- `npm run check`：0 errors / 0 warnings / 0 hints。
- `npm run build`：SQLite prepare/export及数据检查通过，28页构建成功。
- 两个静态检查 `check-chart-routes.mjs`、`check-i18n-routes.mjs`：通过。
- 真实数据run重新计算并生成research plan成功；使用真实capture但故意缺少roster的输入返回1，失败审计目录保留且没有writing-inputs.json。
- 三家央行入口真实抓取均HTTP200；这不证明已完成具体报告期的搜索或研究。
- 没有模型调用、正式稿、publish、commit、push或deploy；数据release和历史周报未改。

模型接入前仍需实现上下文分节/分块和大小限制：当前writing-inputs保留完整Fact Pack供审计，不应把该完整JSON未经筛选直接送进模型。筛选只能缩小上下文，不能让模型决定哪些指标发生更新或改变原factId/数值。
