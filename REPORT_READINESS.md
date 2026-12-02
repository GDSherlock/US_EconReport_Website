# 月度发布覆盖检查

`report:readiness` 是只读、本地、确定性的数据准备审计。数据库没有变化不代表官方没有发布；此检查不根据上期正文或月度变更候选列表决定检查对象。

```sh
npm run report:readiness -- --run var/report-runs/<data-run-id> --input /path/release-manifest.json --capture var/research-runs/<capture-id>
```

Manifest 契约见 `reporting/readiness.mjs` 的 `readinessManifestSchema`。需要绑定 data run、完整报告窗口、研究者审核状态，以及每个官方发布事件的 ID、发布日期、月度统计期、相关 series IDs、抓取 source ID、日期原文与事件原文。日期原文必须可以解析为对应日期；不推断无年份日历的年份，不用抓取日期代替发布日期。

检查范围自动取完整 Fact Pack 中所有 `geography: US` 的月度指标，未被有效事件覆盖的指标逐项记录为 `uncovered_monthly_series`。没有检索记录不等于没有发布；早于本期的单次发布也不能证明本期没有新发布。unknown 地理分类仍需另行核查。

| 状态 | 含义 |
| --- | --- |
| available | 预期统计期有 observed 非空值；零是合法值 |
| released_period_missing | 已到发布日期，预期统计期缺失 |
| released_value_missing | 已到发布日期，但值为空或 missing |
| provisional_value | 对应值仍是 provisional，需要核查 |
| after_cutoff | 发布晚于截止期，不要求本期已有对应值 |
| future_observation | 对应非空值的明确发布日期晚于截止期 |
| future_vintage_unverified | 晚于截止期的发布对应已有值，但值的发布日期未知，无法确认 vintage |
| outside_window | 事件早于本期，不能证明本期发布覆盖 |
| intraday_unknown | 日内截止时间无法仅用发布日期判断 |
| unverified | 来源或日期证据不足 |

输出为不可变 `var/readiness-runs/<id>/`，保存 manifest、抓取来源、检查结果和 metadata。相同输入及代码重复运行复用目录；失败返回非零退出码。所有结果 `publishAllowed: false`。

限制：日历与 series 映射以及检索穷尽性仍需研究者审核，字符串匹配不能证明语义；检查只使用 Fact Pack 近期观察，更早的期数需单独历史核查；available 不证明对应官方 vintage 或没有修订。修订仍由现有数据更新检测处理。

同一统计期可能有多个发布 vintage。未来安排的修订不使早已发布的值变成未来信息；若已有值带有截止前的明确发布日期，保留它，不误判为 future_observation。

**当前是独立审计入口，尚未成为所有窗口的写作和发布命令的强制绑定。** 后续补齐官方日历适配器及覆盖后，需要将 readiness run ID 纳入写作和人审输入身份。不能将审计通过描述为完整发布授权。本阶段不导入数字，不调用 LLM，不修改历史报告、数据 release、数据库 schema、前端或部署配置。

第一批增加 `report:calendar`，生成全量月度身份清单与待审 manifest；支持逐项声明访问失败、历史 vintage 缺失、日历未验证、定义未验证等 gaps。`inventoryComplete` 仅表示全部登记，gaps 始终阻断 readiness。按用户要求，2026-09-29 历史窗口另有持久 publication hold 阻断 CLI 和底层发布。实跑缺口、命令和边界见 [REPORT_DATA_PREPARATION.md](REPORT_DATA_PREPARATION.md)。
