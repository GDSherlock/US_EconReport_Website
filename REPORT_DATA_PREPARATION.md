# 第一批：历史月度数据准备审计

按用户最终选择保留 **2026-09-12 至 2026-09-29**，截止 `2026-09-29T23:59:59.999Z`。交付边界为可重复的全量清单、日历证据、显式缺口和本窗口的发布阻断。**历史数据补齐未完成，不具备写作或发布条件。**

baseline 保留用户授权的 `expanded-20260911` 数据库 edition 事后重建，不能描述为原始发布快照。当前数据仍为 `official-20260928-161226-405774`。今天取得的值不能通过改写时间成为历史 vintage；`--as-of` 也不是历史版本查询。

## 入口与产物

```sh
npm run report:calendar -- --run var/report-runs/<data-run-id> --capture var/research-runs/<capture-id>
npm run report:readiness -- --run var/report-runs/<data-run-id> --capture var/research-runs/<capture-id> --input var/calendar-runs/<calendar-run-id>/release-manifest.json
```

`reporting/monthly-calendar-map.json` 保存 21 个发布族的 series 身份和语义 hash，不保存数字、不决定更新对象。范围始终从完整 Fact Pack 的 US/monthly 推导，当前 229 项。新增未映射指标、口径漂移和重复映射不会静默丢弃。

`reporting/monthly-calendar.mjs` 提取 Fed、Chicago Fed、BEA、Census 的发布日期、统计期和原文；失败来源、无法识别的格式及尚无适配器均留下问题。BEA 无年份行只接受同页明确 selected-year 标题。CFNAI 只取带日期表头的正文段，避开导航和 CFSEC。保留窗口内事件；没有窗口内事件时保留下一次明确安排。不能由此证明穷尽性，自动 manifest 始终 `review.complete: false`。

不可变 `var/calendar-runs/<hash>/` 保存 inventory、extraction、manifest、metadata，身份绑定 data run、capture、mapping、代码版本。重复输入复用，内容或 parent 篡改失败。`readiness` 验证来源、原文、日期及统计期。

`inventoryComplete: true` 只表示每项已登记事件或缺口，**不表示官方日历或数据完整**。任何 declared gap 都是 validation error；失败退出码为 1。

## 2026-10-09 实跑

| 发布族 | 数量 | 结果 |
| --- | ---: | --- |
| employment / cpi / jolts | 70 / 47 / 16 | BLS 直接抓取 HTTP 403 |
| retail / housing / durable / construction / trade | 28 / 2 / 5 / 1 / 3 | Census 直接抓取 HTTP 403 |
| industrial | 2 | 9 月 18 日发布对应 8 月统计期，Fact Pack 缺期 |
| chicago-activity | 1 | 9 月 21 日发布对应 8 月统计期，Fact Pack 缺期 |
| pce-income | 4 | 下一次发布 9 月 30 日，晚于截止，排除 |
| ism / existing-home / sce / michigan | 22 / 10 / 3 / 5 | 日历覆盖及历史 vintage 未验证 |
| m2 / case-shiller / nfib / sentix | 2 / 1 / 1 / 3 | 日历覆盖及历史 vintage 未验证；Sentix US 身份保留 |
| kansas | 1 | 档案抓取成功，仅见旧年份，不能证明 2026 日历 |
| monthly-financial | 2 | 周度指标的历史月度聚合定义未核实 |

229 项 = 3 项已确认发布但缺期 + 4 项截止后发布 + 222 项显式缺口。222 项中：172 项来源访问失败、48 项日历未验证、2 项定义未验证。加上 incomplete review，readiness 共 226 个错误，`passed: false`；每项指标都已登记。

网络受限失败后重试实际网络：6 个日历来源 4 成功、2 HTTP 403。BLS 官方 API dry-run 亦 HTTP 403。BEA 单独 dry-run 成功：4 added、26 unchanged、1046 legacy conflicts 隔离；新增统计期均为 8 月，对应 9 月 30 日发布，且实际获取于 10 月 9 日，不能用于本期。没有 apply、没有新 release、没有直接修改 SQLite 或历史报告。日志及 dry-run 保存在本地 `var/data-preparation-20261009/`。

具体产物：

- Fact Pack：`var/report-runs/ad646986493f14cba1e1102fdb8821c6dd0060379fcf04e91bd469396a2db2cc/`；重新 prepare 复用原 run。
- 日历抓取：`var/research-runs/5d5194e54fe21feacd139f8d615247ebccb817833f915e09e960e0134f733d26/`。
- 月度清单/manifest：`var/calendar-runs/d517c6a85dbfa309d4a0645f76d89917ab55accb1360da66e6486f49f38ab917/`。
- 失败审计：`var/readiness-runs/3d982f84522cce3738c8aec89059466745d9af53a8f8f0f6e3aa7067e11540b8/`。

`var/` 是本地忽略产物，不自动随仓库分发。改变 parser 或 mapping 会生成新 run，保留原审计。

本批将 research policy 升为 `1.1.0`，仅新增官方 Census 主域来源。旧 research validation 若绑定此前 policy hash，需按新策略重新验证；不改写旧产物，不允许替代域名绕过访问挑战。

## 发布阻断与剩余边界

`reporting/publication-holds.json` 登记用户要求阻断的 2026-09-29 日期及失败审计 ID。CLI `report:publish` 和底层 `publishLocal` 均在写文件前检查；更换 cutoff、release、data run 或人工批准不能绕过该日期的 hold。该日期的人审记录不会声明 publishAllowed。先补足并复核历史证据，再明确更改这项记录；重跑命令不会自动解除。

这仅是已知历史窗口的持久阻断，**尚未将所有窗口的 readiness run 强制绑定到研究、写作、人审和发布身份**，通用门槛仍属后续批次。

下一步须取得可审计的截止前原始数据版本、发布日期和修订证据，解决访问失败及聚合定义，再通过既有 updater/importer 处理并保留真实获取时间。如果只有今天获取的新版本，历史时间门槛仍会阻断。保留历史窗口时继续记录缺口；另开当前窗口需另行明确选择。研究补齐、最终写作和发布不属本批交付。

## 验证结果

- `npm test`：149/149 通过（本批新增 8 个月度清单/日历/缺口测试和 1 个发布 hold 测试）。
- `npm run test:api`：39/39 通过。
- `npm run check`：106 文件，0 errors / warnings / hints。
- `npm run build`：8 个 release 校验通过，28 个静态页面生成。
- 图表与双语路由检查、`git diff --check`：通过。
- `report:prepare`、`report:calendar` 与 `report:readiness` 重放复用相同 run。Readiness 保持失败退出码 1、226 errors，这是实际数据缺口，不是测试失败。
- 对真实 data run 执行 `report:publish`，在加载研究/写作及任何文件写入前返回 Publication held（退出码 1）。合成测试另验证人工批准不能绕过 hold，且正常非持有日期仍能发布。

没有 commit、push、deploy；没有改动历史报告、数据快照或生产部署配置。
