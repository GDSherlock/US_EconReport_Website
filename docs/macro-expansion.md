# 美国宏观历史数据扩充

## 实施结果

- 当前版本：`expanded-20260911`，数据来源版本：2026-09-11。
- 413条历史序列（原66条＋新增347条），75个图表定义（原29个＋新增46个），保留7个主题页。
- 新增数据覆盖日、周、月、季、年频；21个CPI权重序列按年度保存。
- 原有66条series对象与4个历史release完全不变；35条正文摘录仍在历史报告专用release，不并入历史库。
- 首页继续展示Research Report，报告正文与图表release引用未改动。

## 覆盖差异

| 工作表 | 新增历史序列数 |
| --- | ---: |
| 季度数据 | 10 |
| 月度数据 | 32 |
| 周度数据 | 4 |
| 美国GDP分稿 | 72 |
| 通胀（月度指标） | 66 |
| 美国ISM制造业PMI（月度指标） | 20 |
| 美国零售销售（月度指标） | 28 |
| 劳动力市场（月度指标） | 81 |
| 美国国债 | 5 |
| 美债 | 10 |
| 德国国债 | 5 |
| 日本国债 | 6 |
| 纽约联储 | 1 |
| 成屋销售 | 7 |

全部474个历史列位置：347新增、66复用、14重复/备选来源、22冗余变化列、9派生列、16隔离。按原始列计数，不表示474个独立经济指标。

## 关键数据质量结论

| 事项 | 证据与处理 |
| --- | --- |
| OIS冲突 | 2026-09-04：历史C8=3.8092%，摘要H3=3.65245%，9月5日报告=3.7933%。未修订既有值；新图表定义明确标注争议，衍生SOFR–OIS同受影响。等待权威口径。 |
| 单位待确认 | 14个零售金额列、GDP库存变化金额、M2流通速度共16列，按用户决定隔离。没有把疑似单位当成已确认值。 |
| 未来日期 | Sentix三项、月度St. Louis/Chicago金融条件、WTI共6个2026-09-30数值被隔离；不改日期、不当成完整9月观测。 |
| 核心CPI重复 | 822个重叠有效数值一致，复用core-cpi，不新增重复序列。旧对象季调元数据unknown保持不变；备选来源明确标注nsa，记入映射。 |
| 总体CPI口径 | 新季调同比与现有总体CPI有475个重叠有效期数值不同，分别保存；不将不同季调口径合并。 |
| 成屋销售环比 | 两表316个重叠期不同，最大差约0.004975个百分点，符合两位小数展示精度差。采用成屋销售专表值，另表原精度差异留审计，不覆盖。 |
| 私人职位空缺重复 | BM区块与EV共有的有效值一致，BM多7个月有效记录，新增总量采用BM；其他行业缺失保留，不借用总量填补。 |
| 国际10年利率 | 德、日原生表与既有国际表重叠有效值一致，复用international-de-10y及international-jp-10y；各自曲线只取所有期限同日完整观测，不补非交易日。 |
| 周度日期 | 保留来源原始观测日。跨周日历变更不强制对齐为星期五；只有同一周历内整周缺口才记missing。 |
| 缺失与极值 | 空值不补零、不前向填充；内部缺期显式记missing。审计保存有效数、缺失数、日期范围及极值，不因波动较大自动删值。 |
| 统计期与发布日期 | 源数据版本、导入日期、观测统计期分开保存；来源未提供的精确发布日期保持null，不能当作实时可得性或历史回测可得性的证明。 |
| 原始与派生 | 源提供序列、源计算指标及网站计算配方分开。信用利差是有效收益率减国债（百分点），不标作OAS；站内利差计算为收益率差×100 bp。 |

## 源文件缺口

- NFIB不确定性长期历史及其他NFIB分项。
- 实际PCE月度水平与增速。
- 可支配收入。
- 个人收入及名义PCE水平。
- M2水平。
- GDP及主要分项完整水平和价格基年。
- 明确命名且定义完整的零售核心/控制组。
- 出口与进口金额水平。

NFIB不确定性仅在周度文字摘要出现，不构成历史列。零售控制组定义与名义金额单位未确认，未从相近分项自行构造。文件外数据未补入。

## 架构和维护

```text
Weekly Research → 报告中显式chartId/releaseId/range
                → 7个主题Chart Library（分项选择）
                → current / 不可变releases / 内容哈希series与charts
                → catalog（统一元数据与图表关系，供未来Dashboard读取）
```

- 映射：`scripts/macro-expansion-map.json`，每个列位置都有decision和seriesId或排除原因。不得在未复核映射时运行自动全列导入。
- 目录：`src/data/macro/catalog/expanded-20260911.json`，列出ID、名称、单位、频率、季调、数据类型、观测数与chartIds。
- 审计：`src/data/macro/catalog/expanded-20260911-quality.json`，包含所有复用和别名逐值比较、缺期、未来值及源文件哈希。
- 隔离原值：`src/data/macro/quarantine/expanded-20260911.json`，16列的原始日期、数值和单元格位置单独保存，单位为null，不被release或图表引用。
- Chart Pages按需加载 `/chart-data/{releaseId}/{locale}/{chartId}.json` 静态数据文件。首次HTML仍有默认图形与表格，不需要后端服务。静态数据省略内部source定位器；报告内图表继续内嵌固定区间。
- 数据：`src/data/macro/series/<sha256>.json`；来源定位器包含工作表、列、原始表头及文件哈希。
- 派生图：net-liquidity、liquidity-weekly-change、sofr-ois、treasury-yields、international-yield-spreads、additional-term-spreads；由同日/同周输入计算，不另造原始观测。周度10Y–2Y可由保留的周度10Y与2Y序列计算，未重复存储。
- 同一经济指标的日频与周频来源分别保留，不假定周频是周均或由日频重采样。字段measure保留来源原始定义。
- 金额单位遵循明确源标签：trade-balance和current-account-balance为亿美元，home-price-median为美元；不以数值大小猜测单位。
- 发布后不得编辑已有release或哈希对象。常规追加/修订使用新releaseId和新批次；历史改值必须给出来源与reason。
- 扩充脚本只适用于本次固定哈希输入。后续文件哈希变化必须审查映射，更新releaseId后另建版本；不得覆盖当前配置来重放不同数据。
- 报告可继续引用旧快照；新报告可显式引用expanded-20260911。并未重做已有报告的原始数据判断或改写其结论。

## 可复现命令

使用Node >=22.19与包含openpyxl的Python；将PYTHON设为实际Python可执行文件。源文件只读。

```sh
"$PYTHON" scripts/import-macro-expansion.py --input "/path/美国数据库20260911.xlsx" --out /tmp/macro-expansion-batch.json
node scripts/prepare-macro-expansion.mjs --batch /tmp/macro-expansion-batch.json
# 检查 .audit.json 和 .prepared.json 后发布；相同批次重放为幂等。
node scripts/prepare-macro-expansion.mjs --batch /tmp/macro-expansion-batch.json --apply
"$PYTHON" -m unittest discover -s tests/python
npm test
npm run data:check
npm run check
npm run build
node scripts/check-chart-routes.mjs
node scripts/check-i18n-routes.mjs
```

提取器会拒绝文件哈希、表头、频率变化以及同一期冲突值。常规更新不依赖Excel在线运行或外部API。

## 浏览器验收（由用户执行）

1. `/`和`/en/`仍为完整最新周报，原有19张图及报告章节不变；历史一期仍14张图。
2. `/charts/`及`/en/charts/`仍为7个主题，合计75个图表定义；主题目录可以滚动并定位各图。
3. 在就业行业、工资、ISM、GDP、CPI等图中切换“选择指标”，标题、曲线、单位、最新日期与数据表同步变化。再切1年/3年/5年/全部，选中的指标保持不变。
4. 图表悬停读数属于当前选中指标；用键盘也能操作下拉框与数据表。
5. CPI权重只显示年度观测，当前最新为2024；1年区间按该序列最后有效年计算，不生成月度权重。
6. 德国曲线为2/5/7/10/15/30年，日本曲线为1/2/3/5/7/10/30年。选择日期后各期限都取同日；来源缺失日不出现在日期选项中。
7. SOFR/OIS图显示3处冲突值及尚未确认说明；目录中不出现被隔离的零售金额、库存金额和M2速度图。
8. 中英文切换后图表数量和数值一致，英文无中文残留。移动端320/390/768px与桌面1024/1440px检查选择器、标题和图例无重叠，表格仅在内部滚动。
9. Network中历史JSON在靠近图表时加载；未加载时默认图表与表格可读，控件暂禁用。断网导致历史加载失败时应有提示，刷新后可重试。Console无新错误。
10. 当前自动验证不包含浏览器视觉或实际鼠标交互验收。

## 本地验证记录

- 46项Node测试及8项Python测试通过。
- Astro检查：0 errors / 0 warnings / 0 hints。
- 构建及根路径、/research/子路径的静态链接、图表数据文件和双语一致性检查通过。
- 相同批次重复发布返回idempotent，历史数值修订数为0。
- 利率页HTML约由21MB降到1.6MB（未压缩文件体积）；完整序列移到按需静态JSON。
- 浏览器验收留给用户，未推送或部署。

## 完整逐列映射

| 编号 | 工作表/表头 | 原始指标 | 处理 | seriesId |
| --- | --- | --- | --- | --- |
| X001 | 季度数据!B5 | 美国:部门生产力和成本指数:企业:每小时产量:当季同比 | 新增 | productivity-yoy |
| X002 | 季度数据!C5 | 美国:部门生产力和成本指数:企业:每小时产量:环比折年率 | 新增 | productivity-qoq-saar |
| X003 | 季度数据!F5 | 美国:经常项目差额:季调 | 新增 | current-account-balance |
| X004 | 季度数据!G5 | 美国:经常项目差额占GDP比重:季调 | 新增 | current-account-gdp |
| X005 | 季度数据!K5 | 美国:出租空置率 | 新增 | rental-vacancy |
| X006 | 季度数据!L5 | 美国:房屋空置率 | 新增 | homeowner-vacancy |
| X007 | 季度数据!M5 | 美国:住房自有率 | 新增 | homeownership |
| X008 | 季度数据!P5 | 美国:货币流通速度:M2:季调 | 隔离待确认 | m2-velocity |
| X009 | 季度数据!S5 | 杠杆率:非金融企业部门:美国 | 新增 | leverage-corporate |
| X010 | 季度数据!T5 | 杠杆率:居民部门:美国 | 新增 | leverage-household |
| X011 | 季度数据!U5 | 杠杆率(按名义价值计):政府部门:美国 | 新增 | leverage-government |
| X012 | 月度数据!B4 | 美国:个人总收入:季调:折年数:环比 | 新增 | personal-income-mom |
| X013 | 月度数据!D4 | 美国:个人总支出:个人消费支出:季调:折年数:环比 | 新增 | nominal-pce-mom |
| X014 | 月度数据!F4 | 美国:零售和食品服务销售额:总计:季调:环比 | 别名/备选核对 | retail-total-mom |
| X015 | 月度数据!K4 | 美国:耐用品:新增订单:季调:环比 | 新增 | durable-orders-mom |
| X016 | 月度数据!M4 | 美国:耐用品:新增订单:季调:当月同比 | 新增 | durable-orders-yoy |
| X017 | 月度数据!N4 | 美国:耐用品除国防外:新增订单:季调:当月同比 | 新增 | durable-nondefense-yoy |
| X018 | 月度数据!O4 | 美国:耐用品除运输外:新增订单:季调:当月同比 | 新增 | durable-ex-transport-yoy |
| X019 | 月度数据!Q4 | 美国:耐用品除国防外:出货量:季调:-美国:耐用品除国防外:总存货量:季调 | 新增 | nondefense-shipments-minus-inventory |
| X020 | 月度数据!S4 | 美国:全部工业部门产能利用率 | 新增 | capacity-total |
| X021 | 月度数据!T4 | 美国:产能利用率:制造业(NAICS):季调 | 新增 | capacity-manufacturing |
| X022 | 月度数据!V4 | 美国:建造支出:折年数:季调:环比 | 新增 | construction-spending-mom |
| X023 | 月度数据!Z4 | 美国:出口金额:季调:同比 | 新增 | exports-yoy |
| X024 | 月度数据!AB4 | 美国:进口金额:季调:同比 | 新增 | imports-yoy |
| X025 | 月度数据!AD4 | 美国:贸易差额:季调 | 新增 | trade-balance |
| X026 | 月度数据!AH4 | 美国:CPI:当月同比 | 复用 | cpi |
| X027 | 月度数据!AI4 | 美国:核心CPI:当月同比 | 复用 | core-cpi |
| X028 | 月度数据!AK4 | 美国:PCE:当月同比 | 复用 | pce |
| X029 | 月度数据!AL4 | 美国:核心PCE:当月同比 | 复用 | core-pce |
| X030 | 月度数据!AP4 | 美国:新增非农就业人数:总计:季调 | 别名/备选核对 | payroll-change |
| X031 | 月度数据!AR4 | 美国:失业率:季调 | 别名/备选核对 | unemployment-rate |
| X032 | 月度数据!AT4 | 美国:私人非农企业全部员工:平均时薪:总计:季调:环比 | 别名/备选核对 | wage-mom |
| X033 | 月度数据!AV4 | 美国:职位空缺数:非农:总计:季调 | 新增 | jolts-openings-total |
| X034 | 月度数据!AY4 | 美国:标准普尔/CS房价指数:20个大中城市:当月同比 | 新增 | case-shiller-20-yoy |
| X035 | 月度数据!BA4 | 美国:成屋销售:折年数:季调 | 别名/备选核对 | home-sales |
| X036 | 月度数据!BB4 | 美国:成屋销售:折年数:季调:环比 | 别名/备选核对 | home-sales-mom |
| X037 | 月度数据!BD4 | 美国:已开工的新建私人住宅:折年数:季调 | 新增 | housing-starts |
| X038 | 月度数据!BE4 | 美国:已开工的新建私人住宅:折年数:季调:环比 | 新增 | housing-starts-mom |
| X039 | 月度数据!BI4 | 美国:密歇根大学消费者信心指数 | 新增 | michigan-sentiment |
| X040 | 月度数据!BJ4 | 美国:密歇根大学消费者预期指数 | 新增 | michigan-expectations |
| X041 | 月度数据!BK4 | 美国:密歇根大学消费者现状指数 | 新增 | michigan-current |
| X042 | 月度数据!BL4 | 美国:密歇根大学:通胀预期变化 | 新增 | michigan-inflation-expected |
| X043 | 月度数据!BM4 | 美国:密歇根大学:5年通胀预期 | 新增 | michigan-inflation-5y |
| X044 | 月度数据!BN4 | 美国:Sentix投资信心指数 | 新增 | sentix-total |
| X045 | 月度数据!BO4 | 美国:Sentix投资信心指数:核心现状指数 | 新增 | sentix-current |
| X046 | 月度数据!BP4 | 美国:Sentix投资信心指数:核心预期指数 | 新增 | sentix-expectations |
| X047 | 月度数据!BQ4 | 美国:芝加哥联储全国活动指数 | 新增 | chicago-activity |
| X048 | 月度数据!BR4 | 美国:全球供应链压力指数(GSCPI) | 别名/备选核对 | gscpi |
| X049 | 月度数据!BS4 | 美国:圣路易斯金融压力指数(月) | 新增 | stl-stress-monthly |
| X050 | 月度数据!BT4 | 美国:芝加哥联储全国金融状况指数(月) | 新增 | nfci-monthly |
| X051 | 月度数据!BU4 | 美国:堪萨斯金融压力指数(月) | 新增 | kansas-stress |
| X052 | 月度数据!BV4 | 美国:中小企业乐观指数:季调 | 新增 | nfib-optimism |
| X053 | 月度数据!BY4 | 美国:M2:季调:环比 | 新增 | m2-mom |
| X054 | 月度数据!BZ4 | 美国:M2:季调:同比 | 新增 | m2-yoy |
| X055 | 周度数据!B4 | 美国:粗钢产量:当周值:周 | 新增 | steel-output |
| X056 | 周度数据!C4 | 美国:粗钢产量:环比:周 | 新增 | steel-output-wow |
| X057 | 周度数据!D4 | 美国:粗钢产量:当周同比:周 | 新增 | steel-output-yoy |
| X058 | 周度数据!G4 | 美国:红皮书商业零售销售:周同比:周 | 复用 | redbook |
| X059 | 周度数据!J4 | 美国:当周初次申请失业金人数:季调:周 | 复用 | initial-claims |
| X060 | 周度数据!K4 | 美国:持续领取失业金人数:季调:周 | 复用 | continued-claims |
| X061 | 周度数据!N4 | 美国:30年期抵押贷款固定利率:周 | 复用 | mortgage-30y |
| X062 | 周度数据!Q4 | 美国:圣路易斯金融压力指数(周):周 | 复用 | stl-stress |
| X063 | 周度数据!R4 | 美国:芝加哥联储全国金融状况指数(周):周 | 复用 | nfci |
| X064 | 周度数据!S4 | 美国:周度经济指数:周 | 复用 | weekly-economic-index |
| X065 | 周度数据!V4 | 美国:存款机构:资产:总资产 | 新增 | depository-assets |
| X066 | 美国GDP分稿!B4 | 美国:GDP:不变价:环比折年率:季调 | 复用 | real-gdp-growth |
| X067 | 美国GDP分稿!F4 | 美国:GDP:不变价:环比折年率:个人消费支出:季调 | 新增 | gdp-consumption-qoq-saar |
| X068 | 美国GDP分稿!G4 | 美国:GDP:不变价:环比折年率:个人消费支出:商品:季调 | 新增 | gdp-goods-qoq-saar |
| X069 | 美国GDP分稿!H4 | 美国:GDP:不变价:环比折年率:个人消费支出:耐用品:季调 | 新增 | gdp-durables-qoq-saar |
| X070 | 美国GDP分稿!I4 | 美国:GDP:不变价:环比折年率:个人消费支出:非耐用品:季调 | 新增 | gdp-nondurables-qoq-saar |
| X071 | 美国GDP分稿!J4 | 美国:GDP:不变价:环比折年率:个人消费支出:服务:季调 | 新增 | gdp-services-qoq-saar |
| X072 | 美国GDP分稿!N4 | 美国:GDP:不变价:环比折年率:国内私人投资总额:季调 | 新增 | gdp-investment-qoq-saar |
| X073 | 美国GDP分稿!O4 | 美国:GDP:不变价:环比折年率:国内私人投资总额:固定投资:季调 | 新增 | gdp-fixed-qoq-saar |
| X074 | 美国GDP分稿!P4 | 美国:GDP:不变价:环比折年率:国内私人投资总额:非住宅:季调 | 新增 | gdp-nonresidential-qoq-saar |
| X075 | 美国GDP分稿!Q4 | 美国:GDP:不变价:环比折年率:国内私人投资总额:建筑:季调 | 新增 | gdp-structures-qoq-saar |
| X076 | 美国GDP分稿!R4 | 美国:GDP:不变价:环比折年率:国内私人投资总额:设备:季调 | 新增 | gdp-equipment-qoq-saar |
| X077 | 美国GDP分稿!S4 | 美国:GDP:不变价:环比折年率:国内私人投资总额:知识产权产品:季调 | 新增 | gdp-ip-qoq-saar |
| X078 | 美国GDP分稿!T4 | 美国:GDP:不变价:环比折年率:国内私人投资总额:住宅:季调 | 新增 | gdp-residential-qoq-saar |
| X079 | 美国GDP分稿!Y4 | 美国:GDP:不变价:环比折年率:政府消费支出和投资总额:季调 | 新增 | gdp-government-qoq-saar |
| X080 | 美国GDP分稿!Z4 | 美国:GDP:不变价:环比折年率:政府消费支出和投资总额:联邦政府:季调 | 新增 | gdp-federal-qoq-saar |
| X081 | 美国GDP分稿!AA4 | 美国:GDP:不变价:环比折年率:政府消费支出和投资总额:州和地方政府:季调 | 新增 | gdp-state-local-qoq-saar |
| X082 | 美国GDP分稿!AB4 | 美国:GDP:不变价:环比折年率:政府消费支出和投资总额:国防:季调 | 新增 | gdp-defense-qoq-saar |
| X083 | 美国GDP分稿!AC4 | 美国:GDP:不变价:环比折年率:政府消费支出和投资总额:非国防:季调 | 新增 | gdp-nondefense-qoq-saar |
| X084 | 美国GDP分稿!AG4 | 美国:GDP:不变价:环比折年率:商品和服务出口:季调 | 新增 | gdp-exports-qoq-saar |
| X085 | 美国GDP分稿!AH4 | 美国:GDP:不变价:环比折年率:商品出口:季调 | 新增 | gdp-goods-exports-qoq-saar |
| X086 | 美国GDP分稿!AI4 | 美国:GDP:不变价:环比折年率:服务出口:季调 | 新增 | gdp-services-exports-qoq-saar |
| X087 | 美国GDP分稿!AJ4 | 美国:GDP:不变价:环比折年率:商品和服务进口:季调 | 新增 | gdp-imports-qoq-saar |
| X088 | 美国GDP分稿!AK4 | 美国:GDP:不变价:环比折年率:商品进口:季调 | 新增 | gdp-goods-imports-qoq-saar |
| X089 | 美国GDP分稿!AL4 | 美国:GDP:不变价:环比折年率:服务进口:季调 | 新增 | gdp-services-imports-qoq-saar |
| X090 | 美国GDP分稿!AP4 | 美国:GDP:不变价:折年数:同比 | 新增 | real-gdp-yoy |
| X091 | 美国GDP分稿!AT4 | 美国:GDP:不变价:折年数:个人消费支出:季调:同比 | 新增 | gdp-consumption-yoy |
| X092 | 美国GDP分稿!AU4 | 美国:GDP:不变价:折年数:个人消费支出:商品:季调:同比 | 新增 | gdp-goods-yoy |
| X093 | 美国GDP分稿!AV4 | 美国:GDP:不变价:折年数:个人消费支出:耐用品:季调:同比 | 新增 | gdp-durables-yoy |
| X094 | 美国GDP分稿!AW4 | 美国:GDP:不变价:折年数:个人消费支出:非耐用品:季调:同比 | 新增 | gdp-nondurables-yoy |
| X095 | 美国GDP分稿!AX4 | 美国:GDP:不变价:折年数:个人消费支出:服务:季调:同比 | 新增 | gdp-services-yoy |
| X096 | 美国GDP分稿!BB4 | 美国:GDP:不变价:折年数:国内私人投资总额:季调:同比 | 新增 | gdp-investment-yoy |
| X097 | 美国GDP分稿!BC4 | 美国:GDP:不变价:折年数:国内私人投资总额:固定投资:季调:同比 | 新增 | gdp-fixed-yoy |
| X098 | 美国GDP分稿!BD4 | 美国:GDP:不变价:折年数:国内私人投资总额:非住宅:季调:同比 | 新增 | gdp-nonresidential-yoy |
| X099 | 美国GDP分稿!BE4 | 美国:GDP:不变价:折年数:国内私人投资总额:建筑:季调:同比 | 新增 | gdp-structures-yoy |
| X100 | 美国GDP分稿!BF4 | 美国:GDP:不变价:折年数:国内私人投资总额:设备:季调:同比 | 新增 | gdp-equipment-yoy |
| X101 | 美国GDP分稿!BG4 | 美国:GDP:不变价:折年数:国内私人投资总额:知识产权产品:季调:同比 | 新增 | gdp-ip-yoy |
| X102 | 美国GDP分稿!BH4 | 美国:GDP:不变价:折年数:国内私人投资总额:住宅:季调:同比 | 新增 | gdp-residential-yoy |
| X103 | 美国GDP分稿!BI4 | 美国:GDP:不变价:折年数:国内私人投资总额:私人存货变化:季调 | 隔离待确认 | gdp-inventory-change-level |
| X104 | 美国GDP分稿!BM4 | 美国:GDP:不变价:折年数:政府消费支出和投资总额:季调:同比 | 新增 | gdp-government-yoy |
| X105 | 美国GDP分稿!BN4 | 美国:GDP:不变价:折年数:政府消费支出和投资总额:联邦政府:季调:同比 | 新增 | gdp-federal-yoy |
| X106 | 美国GDP分稿!BO4 | 美国:GDP:不变价:折年数:政府消费支出和投资总额:州和地方政府:季调:同比 | 新增 | gdp-state-local-yoy |
| X107 | 美国GDP分稿!BP4 | 美国:GDP:不变价:折年数:政府消费支出和投资总额:国防:季调:同比 | 新增 | gdp-defense-yoy |
| X108 | 美国GDP分稿!BQ4 | 美国:GDP:不变价:折年数:政府消费支出和投资总额:非国防:季调:同比 | 新增 | gdp-nondefense-yoy |
| X109 | 美国GDP分稿!BU4 | 美国:GDP:不变价:折年数:商品和服务出口:季调:同比 | 新增 | gdp-exports-yoy |
| X110 | 美国GDP分稿!BV4 | 美国:GDP:不变价:折年数:商品出口:季调:同比 | 新增 | gdp-goods-exports-yoy |
| X111 | 美国GDP分稿!BW4 | 美国:GDP:不变价:折年数:服务出口:季调:同比 | 新增 | gdp-services-exports-yoy |
| X112 | 美国GDP分稿!BX4 | 美国:GDP:不变价:折年数:商品和服务进口:季调:同比 | 新增 | gdp-imports-yoy |
| X113 | 美国GDP分稿!BY4 | 美国:GDP:不变价:折年数:商品进口:季调:同比 | 新增 | gdp-goods-imports-yoy |
| X114 | 美国GDP分稿!BZ4 | 美国:GDP:不变价:折年数:服务进口:季调:同比 | 新增 | gdp-services-imports-yoy |
| X115 | 美国GDP分稿!CD4 | 美国:GDP环比拉动率:个人消费支出:季调 | 新增 | gdp-consumption-contribution |
| X116 | 美国GDP分稿!CE4 | 美国:GDP环比拉动率:个人消费支出:商品:季调 | 新增 | gdp-goods-contribution |
| X117 | 美国GDP分稿!CF4 | 美国:GDP环比拉动率:个人消费支出:耐用品:季调 | 新增 | gdp-durables-contribution |
| X118 | 美国GDP分稿!CG4 | 美国:GDP环比拉动率:个人消费支出:非耐用品:季调 | 新增 | gdp-nondurables-contribution |
| X119 | 美国GDP分稿!CH4 | 美国:GDP环比拉动率:个人消费支出:服务:季调 | 新增 | gdp-services-contribution |
| X120 | 美国GDP分稿!CL4 | 美国:GDP环比拉动率:国内私人投资总额:季调 | 新增 | gdp-investment-contribution |
| X121 | 美国GDP分稿!CM4 | 美国:GDP环比拉动率:国内私人投资总额:固定投资:季调 | 新增 | gdp-fixed-contribution |
| X122 | 美国GDP分稿!CN4 | 美国:GDP环比拉动率:国内私人投资总额:非住宅:季调 | 新增 | gdp-nonresidential-contribution |
| X123 | 美国GDP分稿!CO4 | 美国:GDP环比拉动率:国内私人投资总额:建筑:季调 | 新增 | gdp-structures-contribution |
| X124 | 美国GDP分稿!CP4 | 美国:GDP环比拉动率:国内私人投资总额:设备:季调 | 新增 | gdp-equipment-contribution |
| X125 | 美国GDP分稿!CQ4 | 美国:GDP环比拉动率:国内私人投资总额:知识产权产品:季调 | 新增 | gdp-ip-contribution |
| X126 | 美国GDP分稿!CR4 | 美国:GDP环比拉动率:国内私人投资总额:住宅:季调 | 新增 | gdp-residential-contribution |
| X127 | 美国GDP分稿!CS4 | 美国:GDP环比拉动率:国内私人投资总额:私人存货变化:季调 | 新增 | gdp-inventories-contribution |
| X128 | 美国GDP分稿!CW4 | 美国:GDP环比拉动率:政府消费支出和投资总额:季调 | 新增 | gdp-government-contribution |
| X129 | 美国GDP分稿!CX4 | 美国:GDP环比拉动率:政府消费支出和投资总额:联邦政府:季调 | 新增 | gdp-federal-contribution |
| X130 | 美国GDP分稿!CY4 | 美国:GDP环比拉动率:政府消费支出和投资总额:州和地方政府:季调 | 新增 | gdp-state-local-contribution |
| X131 | 美国GDP分稿!CZ4 | 美国:GDP环比拉动率:政府消费支出和投资总额:国防:季调 | 新增 | gdp-defense-contribution |
| X132 | 美国GDP分稿!DA4 | 美国:GDP环比拉动率:政府消费支出和投资总额:非国防:季调 | 新增 | gdp-nondefense-contribution |
| X133 | 美国GDP分稿!DE4 | 美国:GDP环比拉动率:商品和服务净出口:季调 | 新增 | gdp-net-exports-contribution |
| X134 | 美国GDP分稿!DF4 | 美国:GDP环比拉动率:商品和服务出口:季调 | 新增 | gdp-exports-contribution |
| X135 | 美国GDP分稿!DG4 | 美国:GDP环比拉动率:商品出口:季调 | 新增 | gdp-goods-exports-contribution |
| X136 | 美国GDP分稿!DH4 | 美国:GDP环比拉动率:服务出口:季调 | 新增 | gdp-services-exports-contribution |
| X137 | 美国GDP分稿!DI4 | 美国:GDP环比拉动率:商品和服务进口:季调 | 新增 | gdp-imports-contribution |
| X138 | 美国GDP分稿!DJ4 | 美国:GDP环比拉动率:商品进口:季调 | 新增 | gdp-goods-imports-contribution |
| X139 | 美国GDP分稿!DK4 | 美国:GDP环比拉动率:服务进口:季调 | 新增 | gdp-services-imports-contribution |
| X140 | 通胀（月度指标）!T39 | 美国:CPI:季调:环比 | 新增 | cpi-headline-mom |
| X141 | 通胀（月度指标）!U39 | 美国:CPI:食品:季调:环比 | 新增 | cpi-food-mom |
| X142 | 通胀（月度指标）!V39 | 美国:CPI:家庭食品:环比:季调 | 新增 | cpi-food-home-mom |
| X143 | 通胀（月度指标）!W39 | 美国:CPI:非家用食品:环比:季调 | 新增 | cpi-food-away-mom |
| X144 | 通胀（月度指标）!X39 | 美国:CPI:能源:季调:环比 | 新增 | cpi-energy-mom |
| X145 | 通胀（月度指标）!Y39 | 美国:CPI:能源类商品:环比:季调 | 新增 | cpi-energy-goods-mom |
| X146 | 通胀（月度指标）!Z39 | 美国:CPI:汽油(所有种类):环比:季调 | 新增 | cpi-gasoline-mom |
| X147 | 通胀（月度指标）!AA39 | 美国:CPI:燃油:环比:季调 | 新增 | cpi-fuel-oil-mom |
| X148 | 通胀（月度指标）!AB39 | 美国:CPI:能源服务:环比:季调 | 新增 | cpi-energy-services-mom |
| X149 | 通胀（月度指标）!AC39 | 美国:CPI:电力:环比:季调 | 新增 | cpi-electricity-mom |
| X150 | 通胀（月度指标）!AD39 | 美国:CPI:公共事业(管道)燃气服务:环比:季调 | 新增 | cpi-gas-service-mom |
| X151 | 通胀（月度指标）!AH39 | 美国:核心CPI:季调:环比 | 新增 | cpi-core-mom |
| X152 | 通胀（月度指标）!AI39 | 美国:CPI:商品,不含食品和能源类商品:环比:季调 | 新增 | cpi-core-goods-mom |
| X153 | 通胀（月度指标）!AJ39 | 美国:CPI:新交通工具:环比:季调 | 新增 | cpi-new-vehicles-mom |
| X154 | 通胀（月度指标）!AK39 | 美国:CPI:二手汽车和卡车:环比:季调 | 新增 | cpi-used-vehicles-mom |
| X155 | 通胀（月度指标）!AL39 | 美国:CPI:服装:季调:环比 | 新增 | cpi-apparel-mom |
| X156 | 通胀（月度指标）!AM39 | 美国:CPI:医疗护理商品:环比:季调 | 新增 | cpi-medical-goods-mom |
| X157 | 通胀（月度指标）!AN39 | 美国:CPI:服务,不含能源服务:环比:季调 | 新增 | cpi-core-services-mom |
| X158 | 通胀（月度指标）!AO39 | 美国:CPI:住房租金:环比:季调 | 新增 | cpi-shelter-mom |
| X159 | 通胀（月度指标）!AP39 | 美国:CPI:主要居所租金:环比:季调 | 新增 | cpi-rent-mom |
| X160 | 通胀（月度指标）!AQ39 | 美国:CPI:业主等价租金:环比:季调 | 新增 | cpi-oer-mom |
| X161 | 通胀（月度指标）!AR39 | 美国:CPI:运输服务:环比:季调 | 新增 | cpi-transport-services-mom |
| X162 | 通胀（月度指标）!AS39 | 美国:CPI:医疗护理服务:环比:季调 | 新增 | cpi-medical-services-mom |
| X163 | 通胀（月度指标）!AW39 | 美国:CPI:季调:当月同比 | 新增 | cpi-sa-yoy |
| X164 | 通胀（月度指标）!AX39 | 美国:CPI:食品:季调:当月同比 | 新增 | cpi-food-yoy |
| X165 | 通胀（月度指标）!AY39 | 美国:CPI:家庭食品:同比:季调 | 新增 | cpi-food-home-yoy |
| X166 | 通胀（月度指标）!AZ39 | 美国:CPI:非家用食品:同比:季调 | 新增 | cpi-food-away-yoy |
| X167 | 通胀（月度指标）!BA39 | 美国:CPI:能源:季调:当月同比 | 新增 | cpi-energy-yoy |
| X168 | 通胀（月度指标）!BB39 | 美国:CPI:能源类商品:同比:季调 | 新增 | cpi-energy-goods-yoy |
| X169 | 通胀（月度指标）!BC39 | 美国:CPI:汽油(所有种类):同比:季调 | 新增 | cpi-gasoline-yoy |
| X170 | 通胀（月度指标）!BD39 | 美国:CPI:燃油:同比:季调 | 新增 | cpi-fuel-oil-yoy |
| X171 | 通胀（月度指标）!BE39 | 美国:CPI:能源服务:同比:季调 | 新增 | cpi-energy-services-yoy |
| X172 | 通胀（月度指标）!BF39 | 美国:CPI:电力:同比:季调 | 新增 | cpi-electricity-yoy |
| X173 | 通胀（月度指标）!BG39 | 美国:CPI:公共事业(管道)燃气服务:同比:季调 | 新增 | cpi-gas-service-yoy |
| X174 | 通胀（月度指标）!BK39 | 美国:核心CPI:非季调:同比 | 别名/备选核对 | core-cpi |
| X175 | 通胀（月度指标）!BL39 | 美国:CPI:商品,不含食品和能源类商品:同比:季调 | 新增 | cpi-core-goods-yoy |
| X176 | 通胀（月度指标）!BM39 | 美国:CPI:新交通工具:同比:季调 | 新增 | cpi-new-vehicles-yoy |
| X177 | 通胀（月度指标）!BN39 | 美国:CPI:二手汽车和卡车:同比:季调 | 新增 | cpi-used-vehicles-yoy |
| X178 | 通胀（月度指标）!BO39 | 美国:CPI:服装:季调:当月同比 | 新增 | cpi-apparel-yoy |
| X179 | 通胀（月度指标）!BP39 | 美国:CPI:医疗护理商品:同比:季调 | 新增 | cpi-medical-goods-yoy |
| X180 | 通胀（月度指标）!BQ39 | 美国:CPI:服务,不含能源服务:同比:季调 | 新增 | cpi-core-services-yoy |
| X181 | 通胀（月度指标）!BR39 | 美国:CPI:住房租金:同比:季调 | 新增 | cpi-shelter-yoy |
| X182 | 通胀（月度指标）!BS39 | 美国:CPI:主要居所租金:同比:季调 | 新增 | cpi-rent-yoy |
| X183 | 通胀（月度指标）!BT39 | 美国:CPI:业主等价租金:同比:季调 | 新增 | cpi-oer-yoy |
| X184 | 通胀（月度指标）!BU39 | 美国:CPI:运输服务:同比:季调 | 新增 | cpi-transport-services-yoy |
| X185 | 通胀（月度指标）!BV39 | 美国:CPI:医疗护理服务:同比:季调 | 新增 | cpi-medical-services-yoy |
| X186 | 通胀（月度指标）!BZ39 | 美国:CPI权重:食品 | 新增 | cpi-food-weight |
| X187 | 通胀（月度指标）!CA39 | 美国:CPI权重:家庭食品 | 新增 | cpi-food-home-weight |
| X188 | 通胀（月度指标）!CB39 | 美国:CPI权重:非家用食品 | 新增 | cpi-food-away-weight |
| X189 | 通胀（月度指标）!CC39 | 美国:CPI权重:能源 | 新增 | cpi-energy-weight |
| X190 | 通胀（月度指标）!CD39 | 美国:CPI权重:能源类商品 | 新增 | cpi-energy-goods-weight |
| X191 | 通胀（月度指标）!CE39 | 美国:CPI权重:汽油(所有种类) | 新增 | cpi-gasoline-weight |
| X192 | 通胀（月度指标）!CF39 | 美国:CPI权重:燃油 | 新增 | cpi-fuel-oil-weight |
| X193 | 通胀（月度指标）!CG39 | 美国:CPI权重:能源服务 | 新增 | cpi-energy-services-weight |
| X194 | 通胀（月度指标）!CH39 | 美国:CPI权重:电力 | 新增 | cpi-electricity-weight |
| X195 | 通胀（月度指标）!CI39 | 美国:CPI权重:公共事业(管道)燃气服务 | 新增 | cpi-gas-service-weight |
| X196 | 通胀（月度指标）!CM39 | 美国:CPI权重:商品，不含食品和能源类商品 | 新增 | cpi-core-goods-weight |
| X197 | 通胀（月度指标）!CN39 | 美国:CPI权重:新交通工具 | 新增 | cpi-new-vehicles-weight |
| X198 | 通胀（月度指标）!CO39 | 美国:CPI权重:二手汽车和卡车 | 新增 | cpi-used-vehicles-weight |
| X199 | 通胀（月度指标）!CP39 | 美国:CPI权重:服装 | 新增 | cpi-apparel-weight |
| X200 | 通胀（月度指标）!CQ39 | 美国:CPI权重:医疗护理商品 | 新增 | cpi-medical-goods-weight |
| X201 | 通胀（月度指标）!CR39 | 美国:CPI权重:服务，不含能源服务 | 新增 | cpi-core-services-weight |
| X202 | 通胀（月度指标）!CS39 | 美国:CPI权重:住房租金 | 新增 | cpi-shelter-weight |
| X203 | 通胀（月度指标）!CT39 | 美国:CPI权重:主要居所租金 | 新增 | cpi-rent-weight |
| X204 | 通胀（月度指标）!CU39 | 美国:CPI权重:业主主要居所等价基金 | 新增 | cpi-oer-weight |
| X205 | 通胀（月度指标）!CV39 | 美国:CPI权重:运输服务 | 新增 | cpi-transport-services-weight |
| X206 | 通胀（月度指标）!CW39 | 美国:CPI权重:医疗护理服务 | 新增 | cpi-medical-services-weight |
| X207 | 美国ISM制造业PMI（月度指标）!T22 | 美国:供应管理协会(ISM):制造业PMI | 复用 | ism-manufacturing |
| X208 | 美国ISM制造业PMI（月度指标）!U22 | 美国:ISM:制造业PMI:新订单 | 新增 | ism-mfg-orders |
| X209 | 美国ISM制造业PMI（月度指标）!V22 | 美国:ISM:制造业PMI:产出 | 新增 | ism-mfg-output |
| X210 | 美国ISM制造业PMI（月度指标）!W22 | 美国:ISM:制造业PMI:就业 | 新增 | ism-mfg-employment |
| X211 | 美国ISM制造业PMI（月度指标）!X22 | 美国:ISM:制造业PMI:供应商交付 | 新增 | ism-mfg-deliveries |
| X212 | 美国ISM制造业PMI（月度指标）!Y22 | 美国:ISM:制造业PMI:自有库存 | 新增 | ism-mfg-inventory |
| X213 | 美国ISM制造业PMI（月度指标）!Z22 | 美国:ISM:制造业PMI:客户库存 | 新增 | ism-mfg-customer-inventory |
| X214 | 美国ISM制造业PMI（月度指标）!AA22 | 美国:ISM:制造业PMI:物价 | 新增 | ism-mfg-prices |
| X215 | 美国ISM制造业PMI（月度指标）!AB22 | 美国:ISM:制造业PMI:订单库存 | 新增 | ism-mfg-backlog |
| X216 | 美国ISM制造业PMI（月度指标）!AC22 | 美国:ISM:制造业PMI:新出口订单 | 新增 | ism-mfg-export-orders |
| X217 | 美国ISM制造业PMI（月度指标）!AD22 | 美国:ISM:制造业PMI:进口 | 新增 | ism-mfg-imports |
| X218 | 美国ISM制造业PMI（月度指标）!AG22 | 美国:供应管理协会(ISM):制造业PMI:环比增加 | 冗余不导入 | — |
| X219 | 美国ISM制造业PMI（月度指标）!AH22 | 美国:ISM:制造业PMI:新订单:环比增加 | 冗余不导入 | — |
| X220 | 美国ISM制造业PMI（月度指标）!AI22 | 美国:ISM:制造业PMI:产出:环比增加 | 冗余不导入 | — |
| X221 | 美国ISM制造业PMI（月度指标）!AJ22 | 美国:ISM:制造业PMI:就业:环比增加 | 冗余不导入 | — |
| X222 | 美国ISM制造业PMI（月度指标）!AK22 | 美国:ISM:制造业PMI:供应商交付:环比增加 | 冗余不导入 | — |
| X223 | 美国ISM制造业PMI（月度指标）!AL22 | 美国:ISM:制造业PMI:自有库存:环比增加 | 冗余不导入 | — |
| X224 | 美国ISM制造业PMI（月度指标）!AM22 | 美国:ISM:制造业PMI:客户库存:环比增加 | 冗余不导入 | — |
| X225 | 美国ISM制造业PMI（月度指标）!AN22 | 美国:ISM:制造业PMI:物价:环比增加 | 冗余不导入 | — |
| X226 | 美国ISM制造业PMI（月度指标）!AO22 | 美国:ISM:制造业PMI:订单库存:环比增加 | 冗余不导入 | — |
| X227 | 美国ISM制造业PMI（月度指标）!AP22 | 美国:ISM:制造业PMI:新出口订单:环比增加 | 冗余不导入 | — |
| X228 | 美国ISM制造业PMI（月度指标）!AQ22 | 美国:ISM:制造业PMI:进口:环比增加 | 冗余不导入 | — |
| X229 | 美国ISM制造业PMI（月度指标）!AU22 | 美国:ISM:非制造业PMI | 复用 | ism-services |
| X230 | 美国ISM制造业PMI（月度指标）!AV22 | 美国:ISM:非制造业PMI:商业活动 | 新增 | ism-services-activity |
| X231 | 美国ISM制造业PMI（月度指标）!AW22 | 美国:ISM:非制造业PMI:新订单 | 新增 | ism-services-orders |
| X232 | 美国ISM制造业PMI（月度指标）!AX22 | 美国:ISM:非制造业PMI:就业 | 新增 | ism-services-employment |
| X233 | 美国ISM制造业PMI（月度指标）!AY22 | 美国:ISM:非制造业PMI:供应商交付 | 新增 | ism-services-deliveries |
| X234 | 美国ISM制造业PMI（月度指标）!AZ22 | 美国:ISM:非制造业PMI:库存 | 新增 | ism-services-inventory |
| X235 | 美国ISM制造业PMI（月度指标）!BA22 | 美国:ISM:非制造业PMI:物价 | 新增 | ism-services-prices |
| X236 | 美国ISM制造业PMI（月度指标）!BB22 | 美国:ISM:非制造业PMI:订单库存 | 新增 | ism-services-backlog |
| X237 | 美国ISM制造业PMI（月度指标）!BC22 | 美国:ISM:非制造业PMI:新出口订单 | 新增 | ism-services-export-orders |
| X238 | 美国ISM制造业PMI（月度指标）!BD22 | 美国:ISM:非制造业PMI:进口 | 新增 | ism-services-imports |
| X239 | 美国ISM制造业PMI（月度指标）!BE22 | 美国:ISM:非制造业PMI:库存景气 | 新增 | ism-services-inventory-sentiment |
| X240 | 美国ISM制造业PMI（月度指标）!BI22 | 美国:ISM:非制造业PMI:环比增加 | 冗余不导入 | — |
| X241 | 美国ISM制造业PMI（月度指标）!BJ22 | 美国:ISM:非制造业PMI:商业活动:环比增加 | 冗余不导入 | — |
| X242 | 美国ISM制造业PMI（月度指标）!BK22 | 美国:ISM:非制造业PMI:新订单:环比增加 | 冗余不导入 | — |
| X243 | 美国ISM制造业PMI（月度指标）!BL22 | 美国:ISM:非制造业PMI:就业:环比增加 | 冗余不导入 | — |
| X244 | 美国ISM制造业PMI（月度指标）!BM22 | 美国:ISM:非制造业PMI:供应商交付:环比增加 | 冗余不导入 | — |
| X245 | 美国ISM制造业PMI（月度指标）!BN22 | 美国:ISM:非制造业PMI:库存:环比增加 | 冗余不导入 | — |
| X246 | 美国ISM制造业PMI（月度指标）!BO22 | 美国:ISM:非制造业PMI:物价:环比增加 | 冗余不导入 | — |
| X247 | 美国ISM制造业PMI（月度指标）!BP22 | 美国:ISM:非制造业PMI:订单库存:环比增加 | 冗余不导入 | — |
| X248 | 美国ISM制造业PMI（月度指标）!BQ22 | 美国:ISM:非制造业PMI:新出口订单:环比增加 | 冗余不导入 | — |
| X249 | 美国ISM制造业PMI（月度指标）!BR22 | 美国:ISM:非制造业PMI:进口:环比增加 | 冗余不导入 | — |
| X250 | 美国ISM制造业PMI（月度指标）!BS22 | 美国:ISM:非制造业PMI:库存景气:环比增加 | 冗余不导入 | — |
| X251 | 美国零售销售（月度指标）!S30 | 美国:零售和食品服务销售额:总计:季调:环比 | 新增 | retail-total-mom |
| X252 | 美国零售销售（月度指标）!T30 | 美国:零售和食品服务销售额:杂货店零售业:季调:环比 | 新增 | retail-misc-mom |
| X253 | 美国零售销售（月度指标）!U30 | 美国:零售和食品服务销售额:运动商品、业余爱好物品、书及音乐商店:季调:环比 | 新增 | retail-sport-mom |
| X254 | 美国零售销售（月度指标）!V30 | 美国:零售和食品服务销售额:服装及服装配饰店:季调:环比 | 新增 | retail-clothing-mom |
| X255 | 美国零售销售（月度指标）!W30 | 美国:零售和食品服务销售额:电子和家用电器店:季调:环比 | 新增 | retail-electronics-mom |
| X256 | 美国零售销售（月度指标）!X30 | 美国:零售和食品服务销售额:加油站:季调:环比 | 新增 | retail-gasoline-mom |
| X257 | 美国零售销售（月度指标）!Y30 | 美国:零售和食品服务销售额:日用品商场:季调:环比 | 新增 | retail-general-mom |
| X258 | 美国零售销售（月度指标）!Z30 | 美国:零售和食品服务销售额:机动车辆及零部件店:季调:环比 | 新增 | retail-auto-mom |
| X259 | 美国零售销售（月度指标）!AA30 | 美国:零售和食品服务销售额:保健和个人护理店:季调:环比 | 新增 | retail-health-mom |
| X260 | 美国零售销售（月度指标）!AB30 | 美国:零售和食品服务销售额:食品和饮料店:季调:环比 | 新增 | retail-food-beverage-mom |
| X261 | 美国零售销售（月度指标）!AC30 | 美国:零售和食品服务销售额:家具和家用装饰店:季调:环比 | 新增 | retail-furniture-mom |
| X262 | 美国零售销售（月度指标）!AD30 | 美国:零售和食品服务销售额:食品服务和饮吧:季调:环比 | 新增 | retail-food-service-mom |
| X263 | 美国零售销售（月度指标）!AE30 | 美国:零售和食品服务销售额:建筑材料、园林设备及物料店:季调:环比 | 新增 | retail-building-mom |
| X264 | 美国零售销售（月度指标）!AF30 | 美国:零售和食品服务销售额:无店铺零售业:季调:环比 | 新增 | retail-nonstore-mom |
| X265 | 美国零售销售（月度指标）!AJ30 | 美国:零售和食品服务销售额:总计:季调:同比 | 新增 | retail-total-yoy |
| X266 | 美国零售销售（月度指标）!AK30 | 美国:零售和食品服务销售额:杂货店零售业:季调:同比 | 新增 | retail-misc-yoy |
| X267 | 美国零售销售（月度指标）!AL30 | 美国:零售和食品服务销售额:运动商品、业余爱好物品、书及音乐商店:季调:同比 | 新增 | retail-sport-yoy |
| X268 | 美国零售销售（月度指标）!AM30 | 美国:零售和食品服务销售额:服装及服装配饰店:季调:同比 | 新增 | retail-clothing-yoy |
| X269 | 美国零售销售（月度指标）!AN30 | 美国:零售和食品服务销售额:电子和家用电器店:季调:同比 | 新增 | retail-electronics-yoy |
| X270 | 美国零售销售（月度指标）!AO30 | 美国:零售和食品服务销售额:加油站:季调:同比 | 新增 | retail-gasoline-yoy |
| X271 | 美国零售销售（月度指标）!AP30 | 美国:零售和食品服务销售额:日用品商场:季调:同比 | 新增 | retail-general-yoy |
| X272 | 美国零售销售（月度指标）!AQ30 | 美国:零售和食品服务销售额:机动车辆及零部件店:季调:同比 | 新增 | retail-auto-yoy |
| X273 | 美国零售销售（月度指标）!AR30 | 美国:零售和食品服务销售额:保健和个人护理店:季调:同比 | 新增 | retail-health-yoy |
| X274 | 美国零售销售（月度指标）!AS30 | 美国:零售和食品服务销售额:食品和饮料店:季调:同比 | 新增 | retail-food-beverage-yoy |
| X275 | 美国零售销售（月度指标）!AT30 | 美国:零售和食品服务销售额:家具和家用装饰店:季调:同比 | 新增 | retail-furniture-yoy |
| X276 | 美国零售销售（月度指标）!AU30 | 美国:零售和食品服务销售额:食品服务和饮吧:季调:同比 | 新增 | retail-food-service-yoy |
| X277 | 美国零售销售（月度指标）!AV30 | 美国:零售和食品服务销售额:建筑材料、园林设备及物料店:季调:同比 | 新增 | retail-building-yoy |
| X278 | 美国零售销售（月度指标）!AW30 | 美国:零售和食品服务销售额:无店铺零售业:季调:同比 | 新增 | retail-nonstore-yoy |
| X279 | 美国零售销售（月度指标）!BA30 | 美国:零售和食品服务销售额:总计:季调 | 隔离待确认 | retail-total-level |
| X280 | 美国零售销售（月度指标）!BB30 | 美国:零售和食品服务销售额:食品服务和饮吧:季调 | 隔离待确认 | retail-food-service-level |
| X281 | 美国零售销售（月度指标）!BC30 | 美国:零售和食品服务销售额:机动车辆及零部件店:季调 | 隔离待确认 | retail-auto-level |
| X282 | 美国零售销售（月度指标）!BD30 | 美国:零售和食品服务销售额:家具和家用装饰店:季调 | 隔离待确认 | retail-furniture-level |
| X283 | 美国零售销售（月度指标）!BE30 | 美国:零售和食品服务销售额:电子和家用电器店:季调 | 隔离待确认 | retail-electronics-level |
| X284 | 美国零售销售（月度指标）!BF30 | 美国:零售和食品服务销售额:建筑材料、园林设备及物料店:季调 | 隔离待确认 | retail-building-level |
| X285 | 美国零售销售（月度指标）!BG30 | 美国:零售和食品服务销售额:食品和饮料店:季调 | 隔离待确认 | retail-food-beverage-level |
| X286 | 美国零售销售（月度指标）!BH30 | 美国:零售和食品服务销售额:保健和个人护理店:季调 | 隔离待确认 | retail-health-level |
| X287 | 美国零售销售（月度指标）!BI30 | 美国:零售和食品服务销售额:加油站:季调 | 隔离待确认 | retail-gasoline-level |
| X288 | 美国零售销售（月度指标）!BJ30 | 美国:零售和食品服务销售额:服装及服装配饰店:季调 | 隔离待确认 | retail-clothing-level |
| X289 | 美国零售销售（月度指标）!BK30 | 美国:零售和食品服务销售额:运动商品、业余爱好物品、书及音乐商店:季调 | 隔离待确认 | retail-sport-level |
| X290 | 美国零售销售（月度指标）!BL30 | 美国:零售和食品服务销售额:日用品商场:季调 | 隔离待确认 | retail-general-level |
| X291 | 美国零售销售（月度指标）!BM30 | 美国:零售和食品服务销售额:杂货店零售业:季调 | 隔离待确认 | retail-misc-level |
| X292 | 美国零售销售（月度指标）!BN30 | 美国:零售和食品服务销售额:无店铺零售业:季调 | 隔离待确认 | retail-nonstore-level |
| X293 | 劳动力市场（月度指标）!AU35 | 美国:失业率:季调 | 复用 | unemployment-rate |
| X294 | 劳动力市场（月度指标）!AV35 | 美国:劳动力参与率:季调 | 新增 | participation-rate |
| X295 | 劳动力市场（月度指标）!BE35 | 美国:新增非农就业人数:总计:季调 | 复用 | payroll-change |
| X296 | 劳动力市场（月度指标）!BI35 | 美国:新增非农就业人数:总计:季调:3月移动平均 | 新增 | payroll-change-3m-average |
| X297 | 劳动力市场（月度指标）!BM35 | 美国:职位空缺数:非农:私人:总计:季调 | 新增 | jolts-openings-private |
| X298 | 劳动力市场（月度指标）!BR35 | 美国:新增非农就业人数:私人:商品生产:采矿业:当月值:季调 | 新增 | payroll-mining |
| X299 | 劳动力市场（月度指标）!BS35 | 美国:新增非农就业人数:私人:商品生产:建筑业:当月值:季调 | 新增 | payroll-construction |
| X300 | 劳动力市场（月度指标）!BT35 | 美国:新增非农就业人数:私人:商品生产:制造业:合计:当月值:季调 | 新增 | payroll-manufacturing |
| X301 | 劳动力市场（月度指标）!BU35 | 美国:新增非农就业人数:私人:商品生产:制造业:耐用品:当月值:季调 | 新增 | payroll-durable |
| X302 | 劳动力市场（月度指标）!BV35 | 美国:新增非农就业人数:私人:商品生产:制造业:非耐用品:当月值:季调 | 新增 | payroll-nondurable |
| X303 | 劳动力市场（月度指标）!BW35 | 美国:新增非农就业人数:私人:服务生产:批发业:当月值:季调 | 新增 | payroll-wholesale |
| X304 | 劳动力市场（月度指标）!BX35 | 美国:新增非农就业人数:私人:服务生产:零售业:当月值:季调 | 新增 | payroll-retail |
| X305 | 劳动力市场（月度指标）!BY35 | 美国:新增非农就业人数:私人:服务生产:运输仓储业:当月值:季调 | 新增 | payroll-transport |
| X306 | 劳动力市场（月度指标）!BZ35 | 美国:新增非农就业人数:私人:服务生产:公用事业:当月值:季调 | 新增 | payroll-utilities |
| X307 | 劳动力市场（月度指标）!CA35 | 美国:新增非农就业人数:私人:服务生产:信息业:当月值:季调 | 新增 | payroll-information |
| X308 | 劳动力市场（月度指标）!CB35 | 美国:新增非农就业人数:私人:服务生产:金融活动:当月值:季调 | 新增 | payroll-finance |
| X309 | 劳动力市场（月度指标）!CC35 | 美国:新增非农就业人数:私人:服务生产:专业和商业服务:当月值:季调 | 新增 | payroll-professional |
| X310 | 劳动力市场（月度指标）!CD35 | 美国:新增非农就业人数:私人:服务生产:专业和商业服务:临时支持服务:当月值:季调 | 新增 | payroll-temporary |
| X311 | 劳动力市场（月度指标）!CE35 | 美国:新增非农就业人数:私人:服务生产:教育和保健服务:当月值:季调 | 新增 | payroll-education-health |
| X312 | 劳动力市场（月度指标）!CF35 | 美国:新增非农就业人数:私人:服务生产:教育和保健服务:医疗保健和社会救助:当月值:季调 | 新增 | payroll-health-social |
| X313 | 劳动力市场（月度指标）!CG35 | 美国:新增非农就业人数:私人:服务生产:休闲和酒店业:当月值:季调 | 新增 | payroll-leisure |
| X314 | 劳动力市场（月度指标）!CH35 | 美国:新增非农就业人数:私人:服务生产:其他服务业:当月值:季调 | 新增 | payroll-other |
| X315 | 劳动力市场（月度指标）!CI35 | 美国:新增非农就业人数:政府:当月值:季调 | 新增 | payroll-government |
| X316 | 劳动力市场（月度指标）!CN35 | 美国:失业率:季调 | 别名/备选核对 | unemployment-rate |
| X317 | 劳动力市场（月度指标）!CO35 | 美国:失业率:白人:季调 | 新增 | unemployment-white |
| X318 | 劳动力市场（月度指标）!CP35 | 美国:失业率:黑人或非洲裔美国人:季调 | 新增 | unemployment-black |
| X319 | 劳动力市场（月度指标）!CQ35 | 美国:失业率:西班牙裔或拉丁美洲裔:季调 | 新增 | unemployment-hispanic |
| X320 | 劳动力市场（月度指标）!CR35 | 美国:失业率:亚洲裔:季调 | 新增 | unemployment-asian |
| X321 | 劳动力市场（月度指标）!CU35 | 美国:失业率:U1:季调 | 新增 | unemployment-u1 |
| X322 | 劳动力市场（月度指标）!CV35 | 美国:失业率:U2:季调 | 新增 | unemployment-u2 |
| X323 | 劳动力市场（月度指标）!CW35 | 美国:失业率:U3:季调 | 别名/备选核对 | unemployment-rate |
| X324 | 劳动力市场（月度指标）!CX35 | 美国:失业率:U4:季调 | 新增 | unemployment-u4 |
| X325 | 劳动力市场（月度指标）!CY35 | 美国:失业率:U5:季调 | 新增 | unemployment-u5 |
| X326 | 劳动力市场（月度指标）!CZ35 | 美国:失业率:U6:季调 | 新增 | unemployment-u6 |
| X327 | 劳动力市场（月度指标）!DC35 | 美国:私人非农企业全部员工:平均时薪:总计:季调:环比 | 复用 | wage-mom |
| X328 | 劳动力市场（月度指标）!DD35 | 美国:私人非农企业全部员工:平均时薪:商品生产:合计:季调:环比 | 新增 | wage-goods-mom |
| X329 | 劳动力市场（月度指标）!DE35 | 美国:私人非农企业全部员工:平均时薪:商品生产:采矿业:季调:环比 | 新增 | wage-mining-mom |
| X330 | 劳动力市场（月度指标）!DF35 | 美国:私人非农企业全部员工:平均时薪:商品生产:建筑业:季调:环比 | 新增 | wage-construction-mom |
| X331 | 劳动力市场（月度指标）!DG35 | 美国:私人非农企业全部员工:平均时薪:商品生产:制造业:小计:季调:环比 | 新增 | wage-manufacturing-mom |
| X332 | 劳动力市场（月度指标）!DH35 | 美国:私人非农企业全部员工:平均时薪:商品生产:制造业:耐用品:季调:环比 | 新增 | wage-durable-mom |
| X333 | 劳动力市场（月度指标）!DI35 | 美国:私人非农企业全部员工:平均时薪:商品生产:制造业:非耐用品:季调:环比 | 新增 | wage-nondurable-mom |
| X334 | 劳动力市场（月度指标）!DJ35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:合计:季调:环比 | 新增 | wage-services-mom |
| X335 | 劳动力市场（月度指标）!DK35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:贸易、运输及公用事业:季调:环比 | 新增 | wage-trade-transport-utilities-mom |
| X336 | 劳动力市场（月度指标）!DL35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:贸易、运输及公用事业:批发业:季调:环比 | 新增 | wage-wholesale-mom |
| X337 | 劳动力市场（月度指标）!DM35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:贸易、运输及公用事业:零售业:季调:环比 | 新增 | wage-retail-mom |
| X338 | 劳动力市场（月度指标）!DN35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:贸易、运输及公用事业:运输仓储业:季调:环比 | 新增 | wage-transport-mom |
| X339 | 劳动力市场（月度指标）!DO35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:贸易、运输及公用事业:公用事业:季调:环比 | 新增 | wage-utilities-mom |
| X340 | 劳动力市场（月度指标）!DP35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:信息业:季调:环比 | 新增 | wage-information-mom |
| X341 | 劳动力市场（月度指标）!DQ35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:金融业:季调:环比 | 新增 | wage-finance-mom |
| X342 | 劳动力市场（月度指标）!DR35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:专业和商业服务:季调:环比 | 新增 | wage-professional-mom |
| X343 | 劳动力市场（月度指标）!DS35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:教育和医疗服务:季调:环比 | 新增 | wage-education-health-mom |
| X344 | 劳动力市场（月度指标）!DT35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:休闲和酒店:季调:环比 | 新增 | wage-leisure-mom |
| X345 | 劳动力市场（月度指标）!DU35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:其他服务业:季调:环比 | 新增 | wage-other-mom |
| X346 | 劳动力市场（月度指标）!DZ35 | 美国:私人非农企业全部员工:平均时薪:总计:季调:同比 | 复用 | wage-yoy |
| X347 | 劳动力市场（月度指标）!EA35 | 美国:私人非农企业全部员工:平均时薪:商品生产:合计:季调:同比 | 新增 | wage-goods-yoy |
| X348 | 劳动力市场（月度指标）!EB35 | 美国:私人非农企业全部员工:平均时薪:商品生产:采矿业:季调:同比 | 新增 | wage-mining-yoy |
| X349 | 劳动力市场（月度指标）!EC35 | 美国:私人非农企业全部员工:平均时薪:商品生产:建筑业:季调:同比 | 新增 | wage-construction-yoy |
| X350 | 劳动力市场（月度指标）!ED35 | 美国:私人非农企业全部员工:平均时薪:商品生产:制造业:小计:季调:同比 | 新增 | wage-manufacturing-yoy |
| X351 | 劳动力市场（月度指标）!EE35 | 美国:私人非农企业全部员工:平均时薪:商品生产:制造业:耐用品:季调:同比 | 新增 | wage-durable-yoy |
| X352 | 劳动力市场（月度指标）!EF35 | 美国:私人非农企业全部员工:平均时薪:商品生产:制造业:非耐用品:季调:同比 | 新增 | wage-nondurable-yoy |
| X353 | 劳动力市场（月度指标）!EG35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:合计:季调:同比 | 新增 | wage-services-yoy |
| X354 | 劳动力市场（月度指标）!EH35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:贸易、运输及公用事业:季调:同比 | 新增 | wage-trade-transport-utilities-yoy |
| X355 | 劳动力市场（月度指标）!EI35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:贸易、运输及公用事业:批发业:季调:同比 | 新增 | wage-wholesale-yoy |
| X356 | 劳动力市场（月度指标）!EJ35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:贸易、运输及公用事业:零售业:季调:同比 | 新增 | wage-retail-yoy |
| X357 | 劳动力市场（月度指标）!EK35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:贸易、运输及公用事业:运输仓储业:季调:同比 | 新增 | wage-transport-yoy |
| X358 | 劳动力市场（月度指标）!EL35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:贸易、运输及公用事业:公用事业:季调:同比 | 新增 | wage-utilities-yoy |
| X359 | 劳动力市场（月度指标）!EM35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:信息业:季调:同比 | 新增 | wage-information-yoy |
| X360 | 劳动力市场（月度指标）!EN35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:金融业:季调:同比 | 新增 | wage-finance-yoy |
| X361 | 劳动力市场（月度指标）!EO35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:专业和商业服务:季调:同比 | 新增 | wage-professional-yoy |
| X362 | 劳动力市场（月度指标）!EP35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:教育和医疗服务:季调:同比 | 新增 | wage-education-health-yoy |
| X363 | 劳动力市场（月度指标）!EQ35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:休闲和酒店:季调:同比 | 新增 | wage-leisure-yoy |
| X364 | 劳动力市场（月度指标）!ER35 | 美国:私人非农企业全部员工:平均时薪:私人服务生产:其他服务业:季调:同比 | 新增 | wage-other-yoy |
| X365 | 劳动力市场（月度指标）!EV35 | 美国:职位空缺数:非农:私人:总计:季调 | 别名/备选核对 | jolts-openings-private |
| X366 | 劳动力市场（月度指标）!EW35 | 美国:职位空缺数:非农:私人:建筑业:季调 | 新增 | jolts-openings-construction |
| X367 | 劳动力市场（月度指标）!EX35 | 美国:职位空缺数:非农:私人:制造业:季调 | 新增 | jolts-openings-manufacturing |
| X368 | 劳动力市场（月度指标）!EY35 | 美国:职位空缺数:非农:私人:贸易运输和公用事业:季调 | 新增 | jolts-openings-trade-transport-utilities |
| X369 | 劳动力市场（月度指标）!EZ35 | 美国:职位空缺数:非农:私人:贸易运输和公用事业:零售业:季调 | 新增 | jolts-openings-retail |
| X370 | 劳动力市场（月度指标）!FA35 | 美国:职位空缺数:非农:私人:专业和商业服务:季调 | 新增 | jolts-openings-professional |
| X371 | 劳动力市场（月度指标）!FB35 | 美国:职位空缺数:非农:私人:教育和保健服务:季调 | 新增 | jolts-openings-education-health |
| X372 | 劳动力市场（月度指标）!FC35 | 美国:职位空缺数:非农:私人:教育和保健服务:医疗保健和社会救助:季调 | 新增 | jolts-openings-health-social |
| X373 | 劳动力市场（月度指标）!FD35 | 美国:职位空缺数:非农:私人:休闲住宿业:季调 | 新增 | jolts-openings-leisure |
| X374 | 劳动力市场（月度指标）!FE35 | 美国:职位空缺数:非农:私人:休闲住宿业:艺术、娱乐和休闲:季调 | 新增 | jolts-openings-arts |
| X375 | 劳动力市场（月度指标）!FF35 | 美国:职位空缺数:非农:私人:休闲住宿业:住宿餐饮业:季调 | 新增 | jolts-openings-accommodation-food |
| X376 | 劳动力市场（月度指标）!FG35 | 美国:职位空缺数:非农:政府:总计:季调 | 新增 | jolts-openings-government |
| X377 | 劳动力市场（月度指标）!FH35 | 美国:职位空缺数:非农:政府:州和地方政府:季调 | 新增 | jolts-openings-state-local |
| X378 | 劳动力市场（月度指标）!FN35 | 美国:劳动力参与率:季调 | 别名/备选核对 | participation-rate |
| X379 | 劳动力市场（月度指标）!FO35 | 美国:就业率:季调 | 新增 | employment-population-ratio |
| X380 | 劳动力市场（月度指标）!FP35 | 美国:职位空缺率:非农:总计:季调 | 新增 | jolts-openings-rate |
| X381 | 劳动力市场（月度指标）!FQ35 | 美国:雇佣率:非农:总计:季调 | 新增 | jolts-hiring-rate |
| X382 | 美国国债!R2 | 美国:国债收益率:1个月 | 复用 | treasury-1m |
| X383 | 美国国债!S2 | 美国:国债收益率:2个月 | 复用 | treasury-2m |
| X384 | 美国国债!T2 | 美国:国债收益率:3个月 | 复用 | treasury-3m |
| X385 | 美国国债!U2 | 美国:国债收益率:6个月 | 复用 | treasury-6m |
| X386 | 美国国债!V2 | 美国:国债收益率:1年 | 复用 | treasury-1y |
| X387 | 美国国债!W2 | 美国:国债收益率:2年 | 复用 | treasury-2y |
| X388 | 美国国债!X2 | 美国:国债收益率:3年 | 复用 | treasury-3y |
| X389 | 美国国债!Y2 | 美国:国债收益率:5年 | 复用 | treasury-5y |
| X390 | 美国国债!Z2 | 美国:国债收益率:7年 | 复用 | treasury-7y |
| X391 | 美国国债!AA2 | 美国:国债收益率:10年 | 复用 | treasury-10y |
| X392 | 美国国债!AB2 | 美国:国债收益率:20年 | 复用 | treasury-20y |
| X393 | 美国国债!AC2 | 美国:国债收益率:30年 | 复用 | treasury-30y |
| X394 | 美国国债!AD2 | 美国:国债收益率:通胀指数国债(TIPS):5年 | 新增 | tips-5y |
| X395 | 美国国债!AE2 | 美国:国债收益率:通胀指数国债(TIPS):7年 | 新增 | tips-7y |
| X396 | 美国国债!AF2 | 美国:国债收益率:通胀指数国债(TIPS):10年 | 复用 | tips-10y |
| X397 | 美国国债!AG2 | 美国:国债收益率:通胀指数国债(TIPS):20年 | 新增 | tips-20y |
| X398 | 美国国债!AH2 | 美国:国债收益率:通胀指数国债(TIPS):30年 | 新增 | tips-30y |
| X399 | 美国国债!AI2 | 美国:国债收益率:通胀指数国债(TIPS):长期 | 新增 | tips-long |
| X400 | 美国国债!AJ2 | 美国国债收益率:10年-2年 | 站内可计算 | — |
| X401 | 流动性SOFR-OIS!B1 | SOFRRATE Index | 复用 | sofr |
| X402 | 流动性SOFR-OIS!C1 | USSOC BGN Curncy | 复用 | ois |
| X403 | 流动性SOFR-OIS!D6 | SOFR-OIS利差（bp） | 站内可计算 | — |
| X404 | 美联储金融流动性（负债规模-TGA-逆回购）!B2 | FARBLIAB Index | 复用 | fed-liabilities |
| X405 | 美联储金融流动性（负债规模-TGA-逆回购）!C2 | FARBDTRS Index | 复用 | tga |
| X406 | 美联储金融流动性（负债规模-TGA-逆回购）!D2 | FARWRRA Index | 复用 | reverse-repo |
| X407 | 美联储金融流动性（负债规模-TGA-逆回购）!E8 | 金融流动性规模（百万美元） | 站内可计算 | — |
| X408 | 美债!M26 | 美国:国债收益率:3个月:周 | 新增 | treasury-3m-weekly |
| X409 | 美债!N26 | 美国:国债收益率:2年:周 | 新增 | treasury-2y-weekly |
| X410 | 美债!O26 | 美国:国债收益率:5年:周 | 新增 | treasury-5y-weekly |
| X411 | 美债!P26 | 美国:国债收益率:7年:周 | 新增 | treasury-7y-weekly |
| X412 | 美债!Q26 | 美国:国债收益率:10年:周 | 新增 | treasury-10y-weekly |
| X413 | 美债!R26 | 美国:国债实际收益率:5年期:周 | 新增 | tips-5y-weekly |
| X414 | 美债!S26 | 美国:国债实际收益率:7年期:周 | 新增 | tips-7y-weekly |
| X415 | 美债!T26 | 美国:国债实际收益率:10年期:周 | 新增 | tips-10y-weekly |
| X416 | 美债!U26 | 美国:10年国债-2年期国债:周 | 站内可计算 | — |
| X417 | 美债!V26 | 美国:企业债收益率:美银美国AAA级企业债有效收益率:-美国:国债收益率:10年:周 | 新增 | credit-aaa-spread |
| X418 | 美债!W26 | 美国:企业债收益率:美银美国高收益BB级企业债有效收益率:-美国:国债收益率:10年:周 | 新增 | credit-bb-spread |
| X419 | 汇率!N28 | 美元指数:周 | 复用 | dollar-index |
| X420 | 汇率!O28 | 名义美元指数:广义:周 | 复用 | broad-dollar-index |
| X421 | 汇率!P28 | 名义美元指数:对国外发达经济体:周 | 复用 | advanced-dollar-index |
| X422 | 汇率!Q28 | 名义美元指数:对新兴市场经济体:周 | 复用 | emerging-dollar-index |
| X423 | 汇率!R28 | 欧元兑美元:倒数:周 | 复用 | usd-eur |
| X424 | 汇率!S28 | 英镑兑美元:倒数:周 | 复用 | usd-gbp |
| X425 | 汇率!T28 | 美元兑日元:周 | 复用 | usd-jpy |
| X426 | 汇率!U28 | 澳元兑美元:倒数:周 | 复用 | usd-aud |
| X427 | 汇率!V28 | 美元兑人民币元:周 | 复用 | usd-cny |
| X428 | 汇率!W28 | 美元兑加元:周 | 复用 | usd-cad |
| X429 | 汇率!X28 | 美元兑丹麦克朗:周 | 复用 | usd-dkk |
| X430 | 汇率!Y28 | 美元兑印度卢比:周 | 复用 | usd-inr |
| X431 | 汇率!Z28 | 美元兑墨西哥比索:周 | 复用 | usd-mxn |
| X432 | 汇率!AA28 | 美元兑韩元:周 | 复用 | usd-krw |
| X433 | 汇率!AB28 | 美元兑泰铢:周 | 复用 | usd-thb |
| X434 | 汇率!AC28 | 美元兑瑞士法郎:周 | 复用 | usd-chf |
| X435 | 汇率!AD28 | 美元兑瑞典克朗:周 | 复用 | usd-sek |
| X436 | 德国国债!M3 | 德国:国债收益率:2年期 | 新增 | de-treasury-2y |
| X437 | 德国国债!N3 | 德国:国债收益率:5年期 | 新增 | de-treasury-5y |
| X438 | 德国国债!O3 | 德国:国债收益率:7年期 | 新增 | de-treasury-7y |
| X439 | 德国国债!P3 | 德国:国债收益率:10年期 | 别名/备选核对 | international-de-10y |
| X440 | 德国国债!Q3 | 德国:国债收益率:15年期 | 新增 | de-treasury-15y |
| X441 | 德国国债!R3 | 德国:国债收益率:30年期 | 新增 | de-treasury-30y |
| X442 | 德国国债!S3 | 德国10年-2年利差 | 站内可计算 | — |
| X443 | 日本国债!M3 | 日本:国债利率:1年 | 新增 | jp-treasury-1y |
| X444 | 日本国债!N3 | 日本:国债利率:2年 | 新增 | jp-treasury-2y |
| X445 | 日本国债!O3 | 日本:国债利率:3年 | 新增 | jp-treasury-3y |
| X446 | 日本国债!P3 | 日本:国债利率:5年 | 新增 | jp-treasury-5y |
| X447 | 日本国债!Q3 | 日本:国债利率:7年 | 新增 | jp-treasury-7y |
| X448 | 日本国债!R3 | 日本:国债利率:10年 | 别名/备选核对 | international-jp-10y |
| X449 | 日本国债!S3 | 日本:国债利率:30年 | 新增 | jp-treasury-30y |
| X450 | 日本国债!T3 | 日本10年-2年利差 | 站内可计算 | — |
| X451 | 主要国家国债收益率利差!I2 | 美国:国债收益率:10年 | 复用 | international-us-10y |
| X452 | 主要国家国债收益率利差!J2 | 德国:国债收益率:10年期 | 复用 | international-de-10y |
| X453 | 主要国家国债收益率利差!K2 | 日本:国债利率:10年 | 复用 | international-jp-10y |
| X454 | 主要国家国债收益率利差!L2 | 中国:中债国债到期收益率:10年 | 复用 | international-cn-10y |
| X455 | 主要国家国债收益率利差!M2 | 中债-美债10年利差（bp） | 站内可计算 | — |
| X456 | 主要国家国债收益率利差!N2 | 美债-德债10年利差（bp） | 站内可计算 | — |
| X457 | 主要国家国债收益率利差!O2 | 美债-日本10年利差（bp） | 站内可计算 | — |
| X458 | MOVE 和VIX!F1 | MOVE指数 | 复用 | move |
| X459 | MOVE 和VIX!J2 | 标准普尔500波动率指数(VIX):周 | 复用 | vix |
| X460 | 纽约联储!B4 | 美国:纽约联储:通胀率预期:中位数:1年 | 复用 | inflation-expectation-1y |
| X461 | 纽约联储!C4 | 美国:纽约联储:通胀率预期:中位数:3年 | 复用 | inflation-expectation-3y |
| X462 | 纽约联储!D4 | 美国:纽约联储:通胀率预期:中位数:5年 | 复用 | inflation-expectation-5y |
| X463 | 纽约联储!J2 | 期货结算价(连续):WTI原油 | 新增 | wti-monthly |
| X464 | 纽约联储!K2 | 全球供应链压力指数(GSCPI) | 复用 | gscpi |
| X465 | 成屋销售!B4 | 美国:成屋销量:季调:折年数 | 复用 | home-sales |
| X466 | 成屋销售!C4 | 美国:成屋销量:季调:折年数:环比 | 新增 | home-sales-mom |
| X467 | 成屋销售!D4 | 美国:成屋销量:季调:折年数:当月同比 | 新增 | home-sales-yoy |
| X468 | 成屋销售!E4 | 美国:成屋销量:单户型:季调:折年数 | 新增 | home-sales-single |
| X469 | 成屋销售!F4 | 美国:成屋销量:共管/合作公寓:季调:折年数 | 新增 | home-sales-condo |
| X470 | 成屋销售!G4 | 美国:成屋售价:中位数 | 新增 | home-price-median |
| X471 | 成屋销售!H4 | 美国:成屋售价:中位数:环比 | 新增 | home-price-mom |
| X472 | 成屋销售!I4 | 美国:成屋售价:中位数:当月同比 | 新增 | home-price-yoy |
| X473 | 成屋销售!J4 | 美国:成屋库存量 | 复用 | home-inventory |
| X474 | 成屋销售!K4 | 美国:成屋库存量:可供销售月数 | 复用 | home-months-supply |
