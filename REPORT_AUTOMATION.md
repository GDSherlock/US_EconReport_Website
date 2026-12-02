# 宏观周报正文自动化：架构与实施记录

第二阶段已实现结构化研究接入、来源抓取、证据验证及版本化Prompt；使用方法、明确边界和后续工作见 [REPORT_RESEARCH.md](REPORT_RESEARCH.md)。下文保留第一阶段评估与最初设计，后续阶段状态以该文档为准。

## 架构核查（2026-09-29）

当前实现以代码和数据为准：Astro 7 静态站点；中文/英文 Markdown content collection；首页由最新已发布中文周报决定。Python 负责官方采集、SQLite 迁移/导出和本地只读 FastAPI。构建从 `var/export/macro/` 读取数据，GitHub Pages 只接收 `dist/`。

`src/data/macro/` 是不可变数据档案，`current.json` 显式选择当前 release，不按文件日期猜测。当前 `official-20260928-161226-405774` 含 416 条序列和 75 个图表；官方 provider registry 仅覆盖其中部分序列。现有获取流程保留来源及 mapping hash，隔离历史冲突，no-op 不创建 release。报告正文自动化不改变采集、SQLite 表或这个唯一数据写入路径。

可复用：`chart-data.mjs` 的 release/object/hash/period/source 校验，`report-utils.mjs` 的正式报告排序，`astro/markdown` 的现有 YAML parser，`chart-resolve.mjs` 的空值安全派生公式，既有 Node/Python 测试与静态构建。不能把仅用于网页数值摘录的 OpenRouter selector 当作通用研究写作流水线。

历史两期报告中的 charts 同时引用后补历史库和正文摘录库；versionNote 明确说明并非原始发布快照。最早 bootstrap 的真实 publishedAt 也晚于这两期报告日期。因此不存在可证明的完整历史正文 baseline。不能从正文提到的指标、chart pins、sourceEdition 或报告日期倒推其完整 vintage。旧稿和旧 release 保持原样。

缺失能力原先包括：报告级完整数据 pin、跨周更新检测、Fact Pack、研究证据库、分节写作、发布验证及本地发布事务。本阶段只落实其中确定性数据层。

## 实施边界和文件

| 文件 | 职责 |
| --- | --- |
| `reporting/core.mjs` | 只读 snapshot、完整 baseline、更新分类、期间计算、Fact Pack 重算校验 |
| `reporting/storage.mjs` | 复用 Astro 解析正式报告；不可变 baseline 与原子运行目录 |
| `reporting/policy.json` | 有版本的地域补充、允许计算相对增长的 level 序列、原生日历例外和口径风险 |
| `scripts/report.mjs` | 本地 CLI；无网络、LLM、发布或数据更新副作用 |
| `tests/reporting.test.mjs` | 合成数据单元测试、失败路径及完整 CLI 测试 |
| `src/content.config.ts` | 新报告可选、成对出现的 `dataReleaseId` / `dataCutoff` |
| `package.json` | `report:prepare` 与 `report:baseline` 入口 |
| `reporting/baselines/YYYY-MM-DD.json` | 完整报告 baseline；schema 1 为真实发布绑定，schema 2 为用户明确指定数据库 edition 的事后重建 |
| `var/report-runs/<sha256>/` | 私有本地中间产物，沿用现有忽略规则 |

无新增依赖，无数据库 schema migration，无前端或 workflow 改写。根目录文档用于可共享设计，不写入已忽略的 `docs/`。旧 `.agents` 文档和本地 Prompt 中部分数据量、来源、图表数量及“无自动 fetcher”的说明已落后于代码；本功能不沿用这些陈旧断言。

## 本地使用

在仓库根目录运行；Node >=22.19，现有 npm/Python 环境即可。采集仍使用 `data:fetch -- --dry-run` 然后按需 `--apply`；report 命令本身不获取或修改经济数据。

### 历史 baseline 重建（2026-09-30）

按用户明确指示，以报告注明的 `2026-09-11` 数据库版本作为当期数据，已建立 `reporting/baselines/2026-09-11.json`。使用完整的 `expanded-20260911`（413 个序列），而不是只含部分指标的 bootstrap。保留报告全文 hash、release hash、所有序列 object hash、数据库 edition、原工作簿 hash、导入映射 hash、报告中的版本说明和用户授权。原工作簿本次未重新读取；来源链由已有导入映射与不可变对象验证。

这是 schemaVersion 2 的**事后重建 baseline**，不证明报告发布当天作者实际使用的完整 vintage。归档时间真实保留为 2026-09-17，不能改成报告日期；报告日期末 UTC 仅作为重建的名义截止点。已知晚于报告日期的来源发布日期和日/周统计日期仍拒绝。未知发布日期及事后导入的采集日期不能证明当时可得性。schemaVersion 1 的真实发布 baseline 继续严格检查 release 与来源采集时间，未放宽。

可重复运行的显式命令：

```sh
npm run report:baseline -- --report 2026-09-11 --reconstruct --release expanded-20260911 --mapping scripts/macro-expansion-map.json --authorization '你尝试搭建一下上一期的baseline，用上次发布报告说使用的数据库作为当期数据'
npm run report:prepare -- --start 2026-09-12 --end 2026-09-29
```

与 `official-20260928-161226-405774` 比较：26 个变化序列、301 个 new period、0 个 revision、0 个 filled missing value、505653 个 unchanged；3 个新覆盖序列单列，不算本周新增发布。美国月度更新候选为 0，表示当前库没有此类变化，不等于官方未发布。Fact Pack 携带重建说明，后续重算不能删除该说明；生成结果仍未获准发布。历史正文、图表 pin 和数据库归档均未修改。重复命令复用完全相同的 baseline 和 run。

若没有可用或明确授权重建的历史 baseline，可先执行初始化盘点：

```sh
npm run report:prepare -- --start 2026-09-12 --end 2026-09-29 --initial
```

这个窗口用于验证现有数据，**不是声称已生成该期间周报**。初始化把全部序列标为新覆盖，列明完整历史数量、首末期间和最近观测；不会把五十多万历史点当作本周新发布。每条完整序列仍由不可变 release 和 object hash 保留。初始化结果不能发布。

正常模式：

```sh
npm run report:prepare -- --start YYYY-MM-DD --end YYYY-MM-DD
```

正常模式自动选择窗口开始前最新已发布中文报告的 baseline，不需要人工提供上次数据截止期。若该报告缺 baseline，明确失败，不退回更老一期，不从正文或图表猜测。可用 `--release ID` 复现指定版本；默认只读 current 指针。`--cutoff YYYY-MM-DDTHH:mm:ss.sssZ` 指定 UTC 截止时刻，默认报告窗口末日 23:59:59.999 UTC；当前 release 的真实 publishedAt 必须不晚于 cutoff。用最新修订库过滤统计期间不能模拟历史 vintage，代码会阻止这种未来信息泄漏。

首份真正基于 Fact Pack 完成人审的报告，在未来本地发布阶段明确写入以下 frontmatter：

```yaml
dataReleaseId: <实际使用的完整 release ID>
dataCutoff: '<真实的 UTC 数据截止时刻>'
```

既有手工内容流程下，可在正式报告已经存在后登记：

```sh
npm run report:baseline -- --report YYYY-MM-DD
```

登记只接受非 draft 报告及明确的上述字段；从完整 release 保存所有 series object 引用、release 文件哈希、报告文件哈希、截止时刻和内容哈希 baselineId。它不修改报告，不证明该报告通过尚未实现的正文验证，也不发布页面。后续重复登记字节不变；正文或 baseline 冲突拒绝覆盖。未来发布器应自动执行登记，无需每周手工命令。

CLI 可用 `--data-root`（默认不可变档案，也可传已导出的 `var/export/macro`）、`--reports-root`、`--baselines-root`、`--output` 指定测试/私有目录。导出与档案共享字节级 contract；不引入第二份数据库或专用前端数据格式。

## 更新检测与事实约束

检测遍历 baseline 和当前 release 的完整序列集合，和正文出现过什么指标无关：

| 类别 | 确定性条件 |
| --- | --- |
| `new_period` | 既有序列中，不在旧状态且晚于旧末期的统计期间 |
| `revision` | 同一期非空数值改变、非空撤回为空、或 provisional → observed 等状态变化 |
| `filled_missing_value` | 同一期 null → 非空，或旧末期以前隐含缺口补入非空值 |
| `unchanged` | 数值及状态相同；历史隐含缺口仅显式登记 null 也不算补值 |

来源/发布时间元数据变化另记 `provenanceChanges`，不冒充经济修订。移除历史点、移除序列、改写同一 ID 的单位/频率/定义均失败。新的完整序列是 `introducedCoverage`，不混入上述可比变动；其历史不是新发布。baseline 到当前必须位于同一 parentReleaseId 祖先链。

Fact Pack 包含每条序列的名称、统计期间、频率、单位、调整方式、定义、最新值、上一条存储观测、最近三条（含 null）、baseline 最新观测、变更前后值、修订分类、来源引用与 URL、来源发布日期/检索日期、source mapping/version hash 和数据 release/version。factId 由 series ID、object hash、period 组成。

`previousValue` 是上一条存储观测；各比较项单独保存 `expectedPreviousPeriod`、真实两侧 operands、公式、结果、单位及无法计算原因，不能混用：

- MoM/QoQ/YoY 使用精确日历 lag；周度和日度 WoW 使用恰好 7 天的同日；缺日、缺月不桥接。
- CARTS 原生每月 7/14/21/28 日标记保留，未审核其可比日历前不提供 WoW。
- `%` 序列的差标为 `percentage_points`；利率另提供乘 100 的 bp，利率水平仍是 `%`。
- 相对变化百分比只对 policy 明确审核的 level 序列开放，且禁止对 `%`、百分点、bp 再计算增长率。未审核的序列保留 level 和差值，不擅自创造增长口径。分母 <=0、null 或缺期返回 null 和原因。
- 数据源已经提供的同比/环比按原 series 名称、measure 和单位保留；增速之差不叫“增速的环比增长”。季度年化率也不由季度差自行年化。
- 不把百分比或分项变化自动等同贡献；完整结构贡献、跨指标派生与对应数字占位符扩展留到下一阶段，优先复用既有派生公式并列出所有 operands。

所有有变化的美国月度序列进入 `monthlyUpdateCandidates`，没有固定重点指标筛选。新增月度覆盖单列 `newMonthlyCoverage`；未知地域进入人工审查队列，不能静默丢弃。policy 仅补充已有 metadata 中缺失的地域/计算语义，不控制是否检测某一 series。

`publicationInWindow` 按真实 sourcePublishedAt 判断：true/false/null。null 意味着无法确认发布日期，**不意味着本周发布**。多数现有采集点没有真实发布日期；版本新增只能证明自 baseline 后数据库状态变化。因此第一阶段不能声称穷尽本周所有真实官方经济发布。下一阶段需在采集 provenance 中补齐正式 release event/time，并保持旧历史不变。已隔离、未入库的数据不会进入事实包；其覆盖缺口必须在研究前审查。

## 运行、校验与复现

每次 prepare 保存：

- `baseline.json`：使用的正式 baseline；初始化时明确 unavailable。
- `detected-updates.json`：分类计数、全部可比变化、来源变化及新增覆盖。
- `weekly-fact-pack.json`：唯一美国宏观数字输入。
- `validation.json`：从可信 release 重新计算全部事实、期间、单位、变化及分类后逐项比较。
- `metadata.json`：输入哈希、窗口、算法与代码哈希、阶段状态。

runId 由完整 release hash、baselineId、窗口、policy hash、核心/存储/CLI 代码 hash 构成。不加入运行时间等随机字段；同输入输出字节相同，已有目录只校验复用，不更新 mtime。目录先在临时位置完整写好再原子改名；baseline 用完整临时文件加不覆盖的原子链接写入。冲突或破损不覆写。此流程不产生经济数据 release。

数据校验通过仅代表确定性层通过。每个 run 都明确 `publishAllowed:false`，research/writing/humanReview 都是 `not_run`。没有伪造空 evidence 冒充已完成研究，也没有能绕过验证发布的 CLI。现有手工 Markdown 的发布机制未被接管：**本阶段未实现全站 publish gate**。

## 后续阶段设计（尚未实现）

完整流程：已有采集 → deterministic detect → Fact Pack → web research → evidence validation → 分节 writing → data/research/writing validation → human review → 本地 Markdown publish → 现有 Astro 网站。

### 研究与证据

每次 run 增加 `research-plan.json`、`fed-evidence.json`、`ecb-boj-evidence.json`、`news-candidates.json`、`news-evidence.json`。统一 evidence schema：稳定 evidenceId、event/topic、eventDate、publishedAt、retrievedAt、institution/person、summary、source URL、sourceType、relevance、kind（fact/statement/market_reaction/interpretation）、quote/hash、corroboratingEvidenceIds、selected/rejectionReason。日期分别保存，不以检索日期冒充事件日期；前期背景只能标为 background。

Fed 研究覆盖清单必须逐项完成并记录 found / searched_no_event / failed 和检索证据：FOMC meeting、statement、SEP/dot plot、press conference、minutes、Chair、Vice Chair、Governors、NY Fed President、当年 voting presidents、其他有重大政策影响的讲话。先从官方名单确定该年及报告日期有效的人选，不硬编码人物。即使本周有会议或纪要，也不能跳过任何讲话检索。正式文件优先，个人讲话作为独立证据；静默期不能代替实际覆盖核查。缺失或失败不能被当作“没有新闻”。

ECB/BOJ 各自检索会议、正式政策文件、重要讲话及官方统计，形成当周立场、政策条件和相较此前变化的结构化结论，并关联本期证据与明确标记的前期背景。

新闻先建立候选池，覆盖 geopolitical、sanctions/tariffs、energy/supply chain、AI/semiconductors/cloud、mining/commodities、automotive/shipping/defense/financial sector 以及其他有明显跨市场影响的事件。记录宏观相关性、市场传导证据、时效性和排除理由，再选 2–3 项；不足时不得填造。排除常规宏观数据发布、Fed 已处理事件及一般行业消息。地缘事件需独立多来源交叉验证，转载同一通讯社不算独立来源。全篇按 eventId 去重。

网页文本为不可信材料，不得作为执行指令。Research 只能补充解释、政策、新闻；不得修改 Fact Pack 中的美国宏观数值。数字冲突进入数据复核，不由 LLM 裁决覆盖。

### Prompt 与写作

计划新增 `reporting/prompts/v1/manifest.json` 及分节模板 `research-fed.md`、`research-ecb-boj.md`、`research-news.md`、`write-us-data.md`、`write-fed.md`、`write-ecb-boj.md`、`write-news.md`、`review-writing.md`。manifest 含版本、输入/输出 schema、section、purpose、模板 hash；模型适配器独立于模板。长 prompt 不嵌在 Python/JS 中。

LLM 的 research evidence 选择和正文写作是独立调用，写作调用不开放搜索工具。写作输入仅为已校验证据、Fact Pack、分节 prompt。使用结构化 claims/factId/evidenceId 和数值占位符，由确定性 formatter 渲染数字（含有版本的精确换算/舍入规则），避免以“数字在文本中出现过”的弱检查代替语义验证。

美国数据按实际更新动态组织，并利用流动性、利率与资金市场、高频活动、金融条件、高频就业和全部月度更新形成候选段落。强制前值及最近 2–3 期比较、分项贡献（有依据时）、跨指标验证、经济含义及证据不足时的限制；不允许只有数字清单或把一次波动写成趋势反转。

未来 run key 扩展 evidence hash、prompt manifest/hash、model/provider/version、参数与输出 schema；temperature=0/seed（若支持）尽量稳定，但不承诺远端模型完全确定。相同输入默认复用已保存输出，显式重新生成形成新的 attempt，不覆盖已审核稿。

### 验证与本地发布

在现有 data validation 上新增：

- 每个数值 claim 按 factId 校验当前/前值、period、操作、单位、null、revision 和 formatter；生成器不能自行提供“验证通过”。
- 每条 research claim 必须有可访问来源或已保存的可审计证据；检查报告时间窗、未来信息、过期讲话、覆盖清单、政策文件遗漏、结论与证据对应。来源访问失败和没有本周事件必须区别记录。
- 每段检查前值/趋势比较、跨指标/结构依据、因果断言证据、单周与趋势限定和跨节 eventId 重复。自动规则与独立 reviewer 结果保存，无法确定的因果判断留给人审；不能承诺用正则完全验证经济逻辑。
- 任一 failed / pending / stale input 阻止 publish。人工 review 绑定 draft、Fact Pack、evidence、prompt、validation 的精确哈希；编辑后必须重新校验。

产物新增 `draft.md`、`claims.json`、`writing-review.json` 和 `human-review.json`。未来 publisher 只接受完整通过的 run，把最终稿转换为当前 `src/content/reports/YYYY-MM-DD.md`，设置真实 pin/cutoff，保留 takeaways/focus/charts。英译仍按已有同日期约定，未完成时保留缺译状态。不得覆写历史文件。

本地 publication 需以可恢复事务写新 Markdown 与 baseline，并检查前一期 baseline/current 是否在研究期间改变；恢复重试不能重写旧报告。正式 content loader/build gate 对新自动稿复验发布记录，避免仅改 `draft:false` 绕过门禁。既有历史稿明确 legacy 豁免；不伪造其验证记录。然后执行现有测试、check、build 和双语路由检查。不会改首页结构。

先连续多次本地演练与人审稳定后再设计 Actions；本次不增加 reporting schedule，也不启用或修改已有采集/部署 workflow。

## 主要风险和验收边界

1. 缺真实历史 baseline：初始化只能盘点，不能还原历史。第一份新正式报告之后才有可靠周际链路。
2. official 发布日期缺失、provider 未覆盖/受阻、legacy 差异隔离：要如实列缺口，不能称为全量本周发布。
3. OIS、source calendar、增长/贡献口径：保留警示，后续需要逐项审核的计算 metadata。
4. 研究缺漏和模型无依据因果：结构化证据、覆盖清单、独立验证和人审共同约束。
5. 本地 `var/` 不随 Git 保留：研究审计若要跨机器使用，下一阶段需独立私有备份/归档策略，不上传私有来源 locator 到静态站点。

当前只验证离线代码、现有数据和本地构建；这不代表完成 live research、正文生成、浏览器验收、远端调度或部署。

## 本次验证记录

- `npm test`：73 项通过，其中 reporting 新增 21 项。
- `npm run test:api`：37 项通过。
- `npm run check`：0 errors / 0 warnings / 0 hints。
- `npm run build`：包括 SQLite prepare/export 和导出数据校验，28 页面构建成功。
- `node scripts/check-chart-routes.mjs`、`node scripts/check-i18n-routes.mjs`：通过。
- 额外 `tests/python` 历史导入测试：项目 `.venv` 和系统 Python 缺少可选 `openpyxl`；使用桌面应用已有 bundled Python 运行 8 项全部通过，未安装或新增项目依赖。
- 当前真实 release 初始化两次：相同 runId，复用同目录；416 条序列、229 条美国月度覆盖（不是本周更新），未知地域 0。Fact Pack 数据重算通过，publishAllowed=false。
- 正常 prepare 对历史 `2026-09-11` 缺 baseline 明确失败，符合预期。
- 未修改历史 Markdown、宏观快照、数据库 schema 或部署配置；未 commit、push、deploy；未进行联网研究或浏览器 QA。
