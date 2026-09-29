import expansionCopy from './macro-expansion-copy.en.mjs';
import reportChartCopy from './report-chart-copy.en.mjs';
// Display-only translations. Never alter the immutable data objects or numeric units.
const pairs=`VIX（Cboe 日度收盘）|VIX (Cboe daily close)
Chicago Fed 零售周指数（名义）|Chicago Fed Weekly Index of Retail Trade (nominal)
Cboe 日度收盘值单独展示，原周度 VIX 与 MOVE 保留历史口径。|Cboe daily closes are shown separately; legacy weekly VIX and MOVE retain their original definitions.
CARTS 名义零售周指数为季调月率，保留官方每月 7、14、21、28 日标记；不导入零售销售预测。|CARTS nominal retail trade is a seasonally adjusted monthly rate with native day 7, 14, 21 and 28 labels; sales projections are excluded.
金融流动性规模|Financial liquidity
按工作簿口径：美联储负债 − TGA − 逆回购。该口径是研究用代理指标。|Federal Reserve liabilities minus TGA and reverse repos; a research proxy.
金融流动性|Financial liquidity
美联储负债|Federal Reserve liabilities
财政部一般账户（TGA）|Treasury General Account (TGA)
逆回购|Reverse repos
金融流动性的组成|Liquidity components
分项使用独立尺度；余额变化不等于同方向的流动性贡献。|Components use separate scales. Balance changes do not necessarily contribute to liquidity in the same direction.
流动性周度变化贡献|Weekly liquidity contributions
负债增加记为正贡献，TGA 与逆回购增加记为负贡献；缺少相邻周时不计算。|Increases in liabilities contribute positively; increases in TGA and reverse repos contribute negatively. No calculation without the prior weekly observation.
周度变化贡献|Weekly contributions
负债变化|Change in liabilities
TGA贡献|TGA contribution
逆回购贡献|Reverse repo contribution
净变化|Net change
短端利率与 SOFR–OIS 利差|Short-term rates and the SOFR–OIS spread
OIS 沿用附件代码口径。2026-09-04 附件值与当期报告存在差异，本图展示附件历史序列。|OIS follows the source instrument code. The September 4, 2026 source value differs from the report; this chart shows the stored source history.
SOFR 与 OIS|SOFR and OIS
工作簿周度观测；OIS期限沿用来源代码 USSOC BGN Curncy，未额外推断|Source weekly observations; OIS uses code USSOC BGN Curncy without inferring its tenor.
国债收益率与期限利差|Treasury yields and term spread
名义国债收益率按原始日频展示，期限利差按同一交易日期计算。|Nominal Treasury yields retain daily frequency; spreads match observations on the same date.
国债收益率|Treasury yields
10年 − 2年|10Y − 2Y
美国国债收益率曲线|US Treasury yield curve
每条曲线使用同一日期全部期限的有效观测；期限标签等距排列。|Each curve uses valid observations for all tenors on one date. Tenor labels are equally spaced.
期限结构|Term structure
10年期实际收益率|10-year real yield
使用通胀指数国债收益率，不与事后 CPI 相减。|Uses inflation-indexed Treasury yields, not nominal yields minus realized CPI.
10年 TIPS|10-year TIPS
10年 TIPS 实际收益率|10-year TIPS real yield
实际经济增长|Real economic growth
季度、季调、环比折年率；不等同于同比增长。|Quarterly, seasonally adjusted annualized quarter-on-quarter growth; not year-on-year growth.
实际 GDP 环比折年率|Real GDP growth, quarterly annualized
企业活动调查|Business activity surveys
制造业与非制造业调查并列展示，保留来源指标名称。|Manufacturing and non-manufacturing surveys shown together, retaining the source definitions.
ISM 制造业 PMI|ISM manufacturing PMI
ISM 非制造业 PMI|ISM non-manufacturing PMI
高频需求与经济活动|High-frequency demand and activity
不同口径分面展示，不将两个指标的数值直接比较。|Separate panels retain each measure; their numerical levels are not directly comparable.
红皮书零售周同比|Redbook retail sales, YoY
周度经济指数|Weekly Economic Index
消费价格通胀|Consumer price inflation
同比口径。附件中的不同物价指标可能具有不同的最新统计月份。|Year-on-year changes. The latest available month may differ across price measures.
CPI 同比|CPI, YoY
核心 CPI 同比|Core CPI, YoY
个人消费支出价格通胀|PCE price inflation
同比口径，保留附件精度，不将缺失月份补齐为零。|Year-on-year changes retain source precision. Missing months are not filled with zeros.
PCE 同比|PCE, YoY
核心 PCE 同比|Core PCE, YoY
消费者通胀预期|Consumer inflation expectations
消费者调查中位数；期限为预期跨度，不是观测频率。|Consumer survey medians. Horizons refer to expectations, not observation frequency.
纽约联储通胀预期|New York Fed inflation expectations
全球供应链压力|Global supply chain pressure
月度 GSCPI；空值和无法确认的未完成期间不作为完整观测发布。|Monthly GSCPI. Missing values and unconfirmed incomplete periods are not published as complete observations.
全球供应链压力指数|Global Supply Chain Pressure Index
新增非农就业|Nonfarm payroll gains
季调月增量；后续修订存入新版本，旧报告保留原来引用的数据。|Seasonally adjusted monthly changes. Revisions enter new releases; earlier reports retain their cited data.
非农就业月增量|Monthly payroll change
失业率|Unemployment rate
月度季调失业率，按附件历史序列展示。|Monthly seasonally adjusted unemployment rate from the stored source history.
季调失业率|Unemployment rate, seasonally adjusted
工资增长|Wage growth
私人非农平均时薪；同比与环比分面，保留原始数值精度。|Private nonfarm average hourly earnings. Annual and monthly growth use separate panels and retain source precision.
平均时薪同比|Average hourly earnings, YoY
平均时薪环比|Average hourly earnings, MoM
申请失业金人数|Unemployment insurance claims
两条序列的最新有效日期可能不同，各自标注，不延用前值。|Latest valid dates may differ. Each is identified separately; prior values are not carried forward.
初请失业金|Initial claims
续请失业金|Continued claims
初次申请失业金|Initial claims
持续领取失业金|Continued claims
成屋销售|Existing-home sales
季调折年数，不是当月实际成交套数。|Seasonally adjusted annual rate, not the actual number sold during the month.
成屋销售季调折年数|Existing-home sales, SAAR
住房库存与去化|Housing inventory and months supply
数量和月数分面展示，不共用纵轴。|Inventory and months supply use separate panels and vertical scales.
成屋库存|Existing-home inventory
可供销售月数|Months supply
成屋可供销售月数|Existing homes, months supply
住房融资成本|Housing financing costs
周度利率；与月度住房成交指标分开保留各自频率。|Weekly mortgage rates retain their frequency separately from monthly home sales.
30年固定按揭利率|30-year fixed mortgage rate
金融状况|Financial conditions
采用周度序列，不与工作簿月度版本混接。|Uses the weekly series without splicing in monthly observations.
芝加哥联储全国金融状况|Chicago Fed financial conditions
芝加哥联储全国金融状况指数|Chicago Fed National Financial Conditions Index
金融压力|Financial stress
采用周度序列，保留来源的历史口径。|Weekly observations retain the source historical definition.
圣路易斯金融压力|St. Louis financial stress
圣路易斯金融压力指数|St. Louis Fed Financial Stress Index
债券与股票市场波动|Bond and equity market volatility
两个波动率指数分别展示；沿用附件周度观测，不推断日收盘或周均口径。|The volatility indices are shown separately. Weekly source observations are not assumed to be daily closes or weekly averages.
MOVE 指数|MOVE index
VIX 指数|VIX index
主要国家10年期国债收益率利差|International 10-year sovereign yield spreads
同一日期的10年期收益率相减，再乘100换算为bp。正负方向以各子图标题为准；不对各国休市日自行填值。|Same-date 10-year yield differences are multiplied by 100 for basis points. Panel titles specify direction; no values are inserted for market holidays.
中债 − 美债|China − US
美债 − 德债|US − Germany
美债 − 日债|US − Japan
主要国家利差原始同日序列；沿用来源日历，包括来源已有的非交易日记录，不与其他交易日序列拼接|Uses the source calendar, including non-trading-day records already supplied; not spliced with other trading-day series.
中国10年期国债收益率|China 10-year sovereign yield
美国10年期国债收益率|US 10-year Treasury yield
德国10年期国债收益率|Germany 10-year sovereign yield
日本10年期国债收益率|Japan 10-year sovereign yield
美元指数|US Dollar Index
四条指数分面展示，保留各自口径，不擅自重设基期。|Four separate panels retain each index definition and base period.
广义名义美元指数|Broad nominal dollar index
对发达经济体名义美元指数|Nominal dollar index, advanced economies
对新兴经济体名义美元指数|Nominal dollar index, emerging economies
来源周度指数；各指数基期口径独立，不做跨指数绝对值比较|Source weekly indices retain independent base periods; absolute levels are not compared across indices.
美元兑主要货币|US dollar against major currencies
全部按“1美元兑多少外币”报价；数值上升表示美元相对该货币升值。不同货币分别使用自己的纵轴。|All quotes are foreign currency units per US dollar. An increase means dollar appreciation. Each currency has its own vertical scale.
美元兑其他欧洲货币|US dollar against other European currencies
美元兑其他亚洲与美洲货币|US dollar against other Asian and American currencies`;
export const chartCopyEn={...Object.fromEntries(pairs.split('\n').map(line=>line.split('|'))),...reportChartCopy,...expansionCopy};
chartCopyEn['SOFR（NY Fed 日度）']='SOFR (NY Fed daily)';
chartCopyEn['NY Fed发布的SOFR日度利率，按effectiveDate记录；不填补非发布日，不与历史工作簿周度SOFR混接。']='Official NY Fed daily SOFR by effective date. No filling of non-publication days or splicing with the historical weekly source.';
const legacySofrNote='2026-09-04 OIS存在未解决冲突：历史区3.8092%、摘要区3.65245%、9月5日报告3.7933%。保留历史区既有值，不代表已确认；SOFR−OIS利差同样受影响。OIS期限仍待核实。';
chartCopyEn[legacySofrNote+' 官方日度SOFR独立展示；原周度SOFR与OIS保留历史口径，暂停自动更新。']=chartCopyEn[legacySofrNote]+' Official daily SOFR is shown separately. Historical weekly SOFR and OIS retain their original definitions and are not automatically updated.';
for (const n of [1,2,3,6]) chartCopyEn[`美国国债 ${n}个月`]=`US Treasury ${n}-month`;
for (const n of [1,2,3,5,7,10,20,30]) chartCopyEn[`美国国债 ${n}年`]=`US Treasury ${n}-year`;
for (const n of [1,3,5]) chartCopyEn[`${n}年通胀预期中位数`]=`${n}-year median inflation expectation`;
export const currencies=[['欧元','EUR'],['英镑','GBP'],['日元','JPY'],['澳元','AUD'],['人民币','CNY'],['加元','CAD'],['丹麦克朗','DKK'],['瑞士法郎','CHF'],['瑞典克朗','SEK'],['印度卢比','INR'],['墨西哥比索','MXN'],['韩元','KRW'],['泰铢','THB']];
for(const [name,code] of currencies){
 chartCopyEn[`1美元兑${name}`]=`${code} per USD`;
 chartCopyEn[`美元兑${name}`]=`${code} per USD`;
 chartCopyEn[`${name}/美元`]=`${code}/USD`;
 const prefix=`1美元对应的${name}数量；保留来源周度观测`;
 chartCopyEn[prefix]=`${code} units per US dollar; source weekly observations.`;
 chartCopyEn[prefix+'，来源已是倒数报价，不再取倒数']=`${code} units per US dollar; source weekly observations already use the reciprocal quote. No further inversion.`;
}
export function chartText(value,locale='zh') {
 if(locale!=='en'||!value)return value;
 if(chartCopyEn[value])return chartCopyEn[value];
 if(/[\u3400-\u9fff]/u.test(value))throw new Error(`Missing English chart copy: ${value}`);
 return value;
}
export function localizeChart(resolved,locale='zh') {
 if(locale==='zh')return resolved;
 return {...resolved,definition:{...resolved.definition,title:chartText(resolved.definition.title,locale),note:chartText(resolved.definition.note,locale)},panels:resolved.panels.map(p=>({...p,title:chartText(p.title,locale),...(p.tenors?{tenors:p.tenors.map(t=>({...t,label:t.months<12?`${t.months}M`:`${t.months/12}Y`}))}:{}),series:p.series.map(s=>({...s,name:chartText(s.name,locale)}))})),metadata:resolved.metadata.map(s=>({...s,name:chartText(s.name,locale),measure:chartText(s.measure,locale)}))};
}

chartCopyEn["两个波动率指数分别展示；沿用附件周度观测，不推断日收盘或周均口径。 Cboe 日度收盘值单独展示，原周度 VIX 与 MOVE 保留历史口径。"]=chartCopyEn["两个波动率指数分别展示；沿用附件周度观测，不推断日收盘或周均口径。"]+' '+chartCopyEn["Cboe 日度收盘值单独展示，原周度 VIX 与 MOVE 保留历史口径。"];

chartCopyEn["不同口径分面展示，不将两个指标的数值直接比较。 CARTS 名义零售周指数为季调月率，保留官方每月 7、14、21、28 日标记；不导入零售销售预测。"]=chartCopyEn["不同口径分面展示，不将两个指标的数值直接比较。"]+' '+chartCopyEn["CARTS 名义零售周指数为季调月率，保留官方每月 7、14、21、28 日标记；不导入零售销售预测。"];
