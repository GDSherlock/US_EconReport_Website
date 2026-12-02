# 观澜 · 美国宏观周报

**中文** · [EN](./README.en.md)

**观察宏观，理解变化。**

观澜（MacroWatch）是一个中英文宏观研究周报网站，持续记录美国经济、流动性、货币政策与重要事件。每期以研究判断为主线，结合数据与分析，帮助读者理解本周的变化及后续值得关注的信号。

## 研究优先的阅读体验

首页直接展示最新一期完整报告，按照「标题与摘要 → 本周核心判断 → 数据依据与分析 → 接下来关注」组织阅读。报告包含发布日期、预计阅读时长与章节目录；历史报告按年份分组、按日期倒序收录在研究归档中。

网站沿用暖白底色、衬线标题、克制的强调色、细分隔线与留白。桌面采用正文与侧边目录，手机采用单栏与折叠目录。中文导航为「最新周报 / 研究归档 / 数据图表」，英文对应「Latest report / Archive / Charts」。语言入口为轻量的「中文 · EN」文字组合，当前语言突出显示。

图表是研究的数据与证据层。独立图表页支持查阅历史趋势与统计口径；报告中的图表服务于相关章节的判断，正文始终处于核心位置。

## 页面与语言切换

| 页面 | 中文 URL | 英文 URL |
| --- | --- | --- |
| 最新周报 | `/` | `/en/` |
| 研究归档 | `/archive/` | `/en/archive/` |
| 单期报告 | `/report/YYYY-MM-DD/` | `/en/report/YYYY-MM-DD/` |
| 图表索引 | `/charts/` | `/en/charts/` |
| 图表主题 | `/charts/{topic}/` | `/en/charts/{topic}/` |
| 关于与联系 | `/contact/` | `/en/contact/` |

切换语言进入同一期报告或同一图表主题。图表锚点保留；报告章节按中英文稿的对应顺序映射，便于继续阅读。

两个首页都以最新已发布中文报告的日期选定本期。如果英文正文尚未发布或仍为草稿，英文首页和该期详情页显示待发布提示，并链接同一期中文原文。英文归档保留该期入口并标注待译；网站不会自动显示上一期英文，也不会在访问时生成机器翻译。

## 数据图表与指标解释

| 主题 | 主要指标 |
| --- | --- |
| 流动性 | 金融流动性代理量、美联储负债、TGA、逆回购、周度变化贡献、M2增速、存款机构资产 |
| 利率与收益率曲线 | SOFR / OIS、美德日国债曲线、完整TIPS、期限与跨国利差 |
| 增长与需求 | GDP分项、ISM分项、零售、收入消费、NFIB、企业活动、贸易、生产率与经常账户 |
| 通胀与成本 | CPI分项及年度权重、PCE、消费者通胀预期、供应链压力、WTI |
| 就业与工资 | 行业非农与工资、参与率、就业人口比、U1–U6、JOLTS、初请与续请 |
| 房地产 | 成交与价格、库存、可售月数、开工、按揭、空置与自有率 |
| 金融条件 | 金融状况与压力、信用利差、杠杆率、MOVE / VIX、美元指数与汇率 |

图表支持历史区间选择、数据表查看，以及收益率曲线的观测日期选择。多分项研究图提供指标选择器，按同一主题切换查看。 默认图形与数据表静态生成，交互历史数据接近视口时从带版本的静态JSON按需加载。每张图表下的「指标解释与作用」先给出简要说明，展开后可查看定义、研究用途、变化解读与局限；自行构造或加工的指标另说明计算逻辑和解释边界。

中英文版本共用图表组件、历史时间序列和数据版本。报告内图表固定引用其声明的数据版本与期间；「查看最新数据与完整历史」进入当前语言的对应主题页。

历史数据初始化后，已配置的官方来源通过自动获取、标准化批次与校验新增或修订。更新保留旧报告引用的版本。页面按实际来源标注官方机构及历史 Wind、Bloomberg；数据更新日期与各指标统计截止期分别呈现。指标解释中的定义与方法参考链接用于说明概念，与历史数据来源区分。

报告内图表已覆盖两期的「流动性与高频」「美国经济」全部小节，以及美联储政策段落：2026-09-11 为 19 张，2026-09-05 为 14 张，中英文一致。美国国债收益率曲线分别固定于 2026-09-10、2026-09-04。历史序列用于背景对照，保留正文与后补数据可能不同的说明。

两期报告中原有的 NFIB、职位空缺、贸易和部分就业、住房、ISM 正文摘录图继续保留；仅绘制明确给出的期间与数值，单点不连接成趋势。摘录存入独立不可变版本 `report-excerpts-20260905` / `report-excerpts-20260911`，不切换 `current.json`。这些图标注「报告正文摘录」，不冒充 Wind/Bloomberg 历史序列，也不链接不存在的独立图表页。新增摘录的翻译位于 `src/data/report-chart-copy.en.mjs`。

浏览器验收步骤见 [报告图表验收](docs/report-chart-acceptance.md)。

### 历史数据扩充

当前版本 `expanded-20260911` 包含 **413条历史序列、75个图表定义**，仍组织在7个主题页。源文件474个历史／派生列位置均有映射结论：347新增、66复用、14重复或备选来源核对、22冗余变化列、9派生列、16单位待确认列。CPI权重保留年度频率。

旧版本及既有66条序列对象保持不变，报告正文和固定图表引用不变。OIS争议值未修订，图中明确提示；6个未来月末观测隔离。16个单位待确认列按用户决定不发布。NFIB不确定性等源文件未提供的长期历史记为缺口，不补造。

- [覆盖差异、映射及质量说明](docs/macro-expansion.md)
- 显式映射：`scripts/macro-expansion-map.json`
- 历史目录与质量审计：`src/data/macro/catalog/`
- 扩充图表的双语说明与显示文案：`src/data/macro-expansion-guides.mjs`、`src/data/macro-expansion-copy.en.mjs`

## 内容与组件组织

| 内容 | 维护位置 |
| --- | --- |
| 中文报告 | `src/content/reports/YYYY-MM-DD.md`，`locale: zh`（旧稿默认中文） |
| 英文报告 | `src/content/reports/en/YYYY-MM-DD.md`，`locale: en` |
| 中文指标解释 | `src/data/indicator-guides.mjs` |
| 英文指标解释 | `src/data/indicator-guides.en.mjs` |
| 英文图表显示文案 | `src/data/chart-copy.en.mjs` |
| 共用历史数据与版本 | `src/data/macro/` |
| 共用页面与布局 | `src/components/pages/`、`src/layouts/` |
| 语言与 URL 工具 | `src/lib/i18n.mjs` |

页面使用 Astro 静态生成。中英文路由作为入口，复用同一套页面、布局、图表渲染与交互；正文和指标解释分别编辑。报告按日期关联，新报告无需手动新增路由。

更新中文周报时，同步整理完整英文稿，逐段核对数字、单位换算、比较期间与限定条件，并保持章节层级和顺序一致。双语报告的 `chartId`、`releaseId`、`range`、`selectedPeriod` 及图表顺序保持一致，只翻译 `caption` 和 `versionNote`。无法完成英文稿时，应明确保留缺译状态。

新增图表或调整指标关联时，应同步维护两种语言的解释和展示文案。校验会检查解释覆盖范围、英文图表文案及双语报告的固定图表引用，避免内容或数据版本错配。

周报正文转换、英文翻译及数据更新的 Agent Prompt 位于本地 `docs/Agent_workbook/`，周报入口为 `01_周报正文更新_Prompt.md`。该目录遵循现有忽略规则，不随仓库提交；浏览器验收范围按当次任务约定执行。

## 本地开发与校验

### 周报正文自动化

已实现完整 release baseline、确定性更新检测和 Weekly Fact Pack。历史周报没有可证明的原始数据快照，首次只能显式初始化：

```sh
npm run report:prepare -- --start 2026-09-12 --end 2026-09-29 --initial
```

产物保存在 `var/report-runs/<hash>/`；相同输入重复运行复用原产物，不创建数据 release。未来正式报告明确 `dataReleaseId` / `dataCutoff` 后，可用 `npm run report:baseline -- --report YYYY-MM-DD` 保存完整 baseline，之后 prepare 自动选择上一期。架构见 [REPORT_AUTOMATION.md](REPORT_AUTOMATION.md)。

第二阶段提供 `report:research-plan`、`report:research-capture`、`report:research-validate`：生成检索任务、抓取指定公开URL、验证结构化证据，通过后导出分节写作输入。完整搜索需联网研究员/agent执行；版本化Prompt独立保存，失败保留审计记录。LLM正文生成与本地发布尚未实现，所有运行仍禁止发布。详见 [REPORT_RESEARCH.md](REPORT_RESEARCH.md)。

需要 Node.js **>= 22.19.0** 和 Python **>= 3.9**；首次运行先按下方 SQLite 数据服务章节安装后端依赖。

```sh
npm install
npm run dev
```

```sh
npm run data:inventory
npm test
npm run check
npm run build
node scripts/check-chart-routes.mjs
node scripts/check-i18n-routes.mjs
npm run preview
```

`data:inventory` 输出实际维护的指标、最新有效期间与数值、图表及关联关系。构建前自动执行数据校验；路由检查脚本在构建后运行。

部署到子路径时，可通过 `PAGES_BASE_PATH` 配置路径，通过 `PAGES_SITE` 配置站点地址；两个路由检查脚本使用相应的 `--base /subpath/` 参数。本地数据写入、构建和预览不会自动推送或部署。

本站内容仅供研究与交流，不构成投资建议。联系信息与完整免责声明见网站「关于与联系」页面。

## SQLite 数据服务与静态部署

本地数据链路为「来源/批次 → SQLite → FastAPI → 图表」；生产链路为「SQLite → JSON 导出 → Astro → GitHub Pages」。保留现有图表、路由和历史版本。`src/data/macro/` 作为不可变快照供审计和 CI 重建数据库，实际构建读取 `var/export/macro/`。

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
npm ci
npm run dev
```

`npm run dev` 自动迁移/导出并启动 FastAPI 和 Astro；`npm run build` 自动执行数据库导出与静态构建。API 文档位于 `http://127.0.0.1:8000/docs`。新增后端验证：`npm run test:api`。密钥仅放在 `.env` / GitHub Secrets，禁止前端变量前缀。FRED、BLS、BEA、NY Fed SOFR 和美国财政部收益率曲线已实现获取适配器。使用 `npm run data:fetch -- --dry-run` 预检，`npm run data:fetch -- --apply` 写入；范围、历史差异隔离和 GitHub 定时更新启用条件见 [DATA_INGESTION.md](DATA_INGESTION.md)。

数据库表、接口参数、更新与故障恢复、CI 流程见 [数据架构文档](DATA_ARCHITECTURE.md)。

官方公开数据更新：`npm run data:publications -- --output var/publications-review` 可分别检查 ISM、NY Fed SCE/GSCPI、密歇根大学、Cboe、Chicago Fed 和德国央行。加 `--apply` 发布已验证且有变化的数据；任一来源失败会返回失败状态，其余来源继续处理。ISM 从公开 PMI Reports 首页发现 `View Report` 链接，优先解析月报 `At a Glance` 表；公开报告不可用时检查官方 Reports 首页、直达月报和 Inside Supply Management 当月文章。认证跳转会在请求前拦截。在数据采集链路中，OpenRouter 仅用作独立证据诊断工具，配置及限制见 [DATA_INGESTION.md](DATA_INGESTION.md)。

第三阶段已提供本地结构化写作、受控数值引用、独立语义审查与不可变缓存。使用 `npm run report:write -- --run <data-run> --research <validated-research-run>`；复用现有 OpenRouter 配置，生成草稿只保存在 `var/`，仍禁止正式发布。真实研究包未完成前不会绕过门槛调用写作。操作与限制见 [REPORT_WRITING.md](REPORT_WRITING.md)。

第四阶段新增综合判断与摘要、报告级审查、人审内容绑定及可恢复本地发布。入口为 `report:review-plan`、`report:review`、`report:publish`；发布成功同步登记下一期使用的 baseline，初始化数据和缺少人审的报告仍被阻断。操作与真实数据限制见 [REPORT_PUBLICATION.md](REPORT_PUBLICATION.md)。

月度发布覆盖审计：`report:calendar` 准备全量清单和待审 manifest；`report:readiness` 检查官方证据、缺期、空值及截止期，不将“数据库未变化”当作“没有发布”。尚未接入所有窗口的写作/发布绑定；2026-09-29 已按用户要求设持久发布阻断。契约见 [REPORT_READINESS.md](REPORT_READINESS.md)，第一批实跑缺口和边界见 [REPORT_DATA_PREPARATION.md](REPORT_DATA_PREPARATION.md)。
