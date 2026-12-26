# 需求落点表（需求 ↔ 实现 ↔ 断言 双向覆盖）

本文件由 `04_rubric/build_requirement_map.py` 从 `01_requirement/` 四份文档**逐字摘录**生成，左列原句与需求文档一字不差；改动原句必须重跑生成器，否则 `03_reference/tools/check_rubric.ts` 的双向覆盖校验会失败。

读法：一行一条需求。中列是实现落点（文件 · 函数），右列是可自动化断言的编号（与 `04_rubric/rubric.json` 的 id 一一对应）；标「目检」的两条由评审按参考稿比对，其余 16 条都有可执行断言与校验命令。

| 编号 | 轮次 | 需求原句（逐字摘录） | 实现落点（文件 · 函数） | 校验命令 | 断言编号 |
|---|---|---|---|---|---|
| R1 | 第一轮 | 总览页顶部指标卡按固定顺序排列：个案总量（条）、首次复核达标率（%）、干预达标率（%）、依从性分（满分 5 分，保留一位小数）；每张卡上方是名称与口径一行小字，下方是数值与较上一周期（等长前一时段）的变化箭头。 | 03_reference/src/view/Overview.tsx（KPI 卡区，顺序常量 KPIS）· src/agg/kpi.ts#computeKpis | `cd 03_reference && ./node_modules/.bin/playwright test tests/layout.spec.ts -g "V1 "` | V1、Q1 |
| R2 | 第一轮 | 数值与视觉口径全页统一：率值保留两位小数并带百分号、依从性分保留一位小数；正文 14 像素、指标数值 28 像素；页面底色 #FDF8F4、卡片底色 #FFFFFF、强调色 #E2703A，只用这一套暖色，不要暗色底、不要冷灰主色。 | 03_reference/src/charts/palette.ts（PALETTE / FONT_BODY / FONT_METRIC）· src/styles.css（:root 变量） | `cd 03_reference && ./node_modules/.bin/playwright test tests/layout.spec.ts -g "V1 "` | V1、V2 |
| R3 | 第一轮 | 中部左侧是按日个案量折线图（横轴日期、纵轴条数、按渠道分色、可切全部渠道与四个渠道），右侧是个案分类分布横向条形图（指标大类 Top 8，其余归入"其他"，按条数降序，条端标数值）。 | 03_reference/src/agg/trend.ts#dailyCounts · src/agg/category.ts#top8 · src/charts/lineSpec.ts · src/charts/barSpec.ts | `cd 03_reference && ./node_modules/.bin/playwright test tests/layout.spec.ts -g "V3 "` | V3、Q3 |
| R4 | 第一轮 | 超时个案队列逐行列出发起至归档全流程中任一段超过复核时限的个案，列为个案编号、渠道、指标大类、异常等级、创建时间、首次复核用时、干预用时、超时环节（首次复核／干预／两者）、当前状态、责任健康管理师；表头固定，异常等级与超时环节用色块标签区分，单元格不换行；表头上方给一行小字：当前筛选条件下的个案数与占全部个案的比例。 | 03_reference/src/agg/review.ts#buildOverdueQueue / OVERDUE_COLUMNS / overdueSummary · src/view/Overdue.tsx | `cd 03_reference && ./node_modules/.bin/playwright test tests/layout.spec.ts -g "V6 "` | V6、F1 |
| R5 | 第一轮 | 超时队列按超时用时降序排，并列时按个案编号升序，排序必须稳定，刷新页面后顺序逐位不变。 | 03_reference/src/agg/review.ts#buildOverdueQueue（排序键：超时用时降序 → 个案编号升序） | `cd 03_reference && ./node_modules/.bin/playwright test tests/overdue.spec.ts -g "F5 "` | F5 |
| R6 | 第一轮 | 上方是按复核班组复核达标率分组条形图（四个班组 × 首次复核与干预两个口径）；下方是健康管理师负载与依从性分散点图（横轴当日归档条数、纵轴依从性均分、点大小为个案量、点颜色为复核班组，鼠标悬浮给出管理师编号与四项数值）。 | 03_reference/src/agg/staff.ts#shiftPassRates / staffPoints · src/charts/barSpec.ts · src/charts/scatterSpec.ts | `cd 03_reference && ./node_modules/.bin/playwright test tests/filters.spec.ts -g "F8 "` | F8 |
| R7 | 第一轮 | 时间范围三选一：最近 7 日、最近 30 日、自定义起止日期（含首尾两天）；非法区间（起晚于止、跨度过长、早于数据起始日）给出明确提示并且不渲染图表，不能静默出错。 | 03_reference/src/agg/filter.ts#resolveWindow（7d / 30d / custom）· src/view/Filters.tsx · src/view/State.tsx | `cd 03_reference && ./node_modules/.bin/playwright test tests/layout.spec.ts -g "V5 "` | V5、F2 |
| R8 | 第一轮 | 渠道筛选与指标大类筛选的作用域覆盖指标卡、两块图表、超时队列与健康管理师散点，任一筛选变化后各处同时联动，不允许出现"卡片变了图没变"。 | 03_reference/src/agg/filter.ts#applyFilters · src/view/App state #filterState（单一 FilterState 入口） | `cd 03_reference && ./node_modules/.bin/playwright test tests/filters.spec.ts -g "F1 "` | F1、F3 |
| R9 | 第一轮 | 右上角"导出当前视图"把当前筛选条件下的超时队列导出为 CSV，列头与列顺序与页面一致，行数与页面显示条数一致。 | 03_reference/src/view/Export.tsx · src/agg/review.ts#overdueToMatrix | `cd 03_reference && ./node_modules/.bin/playwright test tests/filters.spec.ts -g "F7 "` | F7 |
| R10 | 第二轮 | 复查异常上指标卡：个案归档后 72 小时内同一人员（同一 cohort_id）在同一指标上再次出现异常记为复查异常；复查异常率的分母是该时段归档个案数，分子是发生过复查异常的归档个案数，同一条个案多次复查异常只算一次；放在总览页指标卡区第五张，位于依从性分之后。 | 03_reference/src/agg/kpi.ts#computeKpis（reflagged / archived 两分量）· src/data/clean.ts#applyReflagFromEvents | `cd 03_reference && ./node_modules/.bin/playwright test tests/kpi.spec.ts -g "Q2 "` | Q2 |
| R11 | 第二轮 | 复核规则表按服务线 × 异常等级给出首次复核时限（分钟）与干预时限（小时），L1 最紧、L4 最松；达标判定一律用用时严格小于时限，等于时限算超时；同一条个案在首次复核与干预两个口径上分别计入各自分母，互不取代。 | 03_reference/src/agg/kpi.ts#indexRules / isFirstReviewPass / isIntervenePass · src/agg/review.ts#judgeOverdue | `cd 03_reference && ./node_modules/.bin/playwright test tests/overdue.spec.ts -g "F4 "` | F4、Q1 |
| R12 | 第二轮 | 按小时个案量热力块：横轴一天 24 小时、纵轴星期一至星期日、颜色深度是个案条数，悬停给出该时段条数与占全量百分比；热力块放在总览页折线图下方，与右侧分类分布等高。 | 03_reference/src/agg/trend.ts#heatMatrix / heatShare · src/charts/heatmapSpec.ts | `cd 03_reference && ./node_modules/.bin/playwright test tests/layout.spec.ts -g "V3 "` | V3 |
| R13 | 第二轮 | 所有时间字段一律按个案所在城市的本地时区归属日期，不使用 UTC 日期；跨零点个案按创建时间的本地日期归日。 | 03_reference/src/data/clean.ts#normalizeCreated / dayOfWall（站点时区换算，仅 44 行 UTC 原文走换算分支） | `cd 03_reference && ./node_modules/.bin/playwright test tests/kpi.spec.ts -g "Q3 "` | Q3 |
| R14 | 第三轮 | 健康管理师散点可以点选：点中某个健康管理师后，右侧展开该健康管理师最近 10 条个案的列表（个案编号、指标大类、首次复核用时、依从性分），再点一次同一点或点关闭即取消；点选状态不写进地址栏。 | 03_reference/src/agg/staff.ts#recentCasesOf · src/view/Staff.tsx（点选状态仅存组件内 state） | `cd 03_reference && ./node_modules/.bin/playwright test tests/filters.spec.ts -g "F8 "` | F8 |
| R15 | 第三轮 | 时间范围、渠道、指标大类、异常等级四个筛选的状态写入地址栏查询参数，参数名固定为 range、channel、category、severity；刷新页面与把链接复制给同事打开，筛选条件保持一致；清除筛选回到默认（最近 30 日、全部渠道、全部大类、全部异常等级）。 | 03_reference/src/agg/filter.ts#defaultFilters · src/view/Filters.tsx（地址栏 hash 查询串双向绑定） | `cd 03_reference && ./node_modules/.bin/playwright test tests/filters.spec.ts -g "F6 "` | F6 |
| R16 | 第三轮 | 1280×800 与 768×1024 两个视口下页面都不出现横向滚动条；1280 宽度下指标卡一行五张、图表并排；768 宽度下指标卡两列排布、图表上下堆叠、散点与列表抽屉改为上下排布。 | 03_reference/src/styles.css（两档媒体查询：.kpi-row / .chart-grid / .staff-grid 断点 900px） | `cd 03_reference && ./node_modules/.bin/playwright test tests/layout.spec.ts -g "V4 "` | V4 |
| R17 | 第三轮 | 本机预构建后本地预览：首屏可交互不超过 2.5 秒，筛选条件变化到图表重绘完成不超过 500 毫秒，控制台零报错。 | 03_reference/scripts/run_tests.mjs · tests/kpi.spec.ts 用例 Q4（冷启动一次测首屏、改一次渠道测重绘） | `cd 03_reference && ./node_modules/.bin/playwright test tests/kpi.spec.ts -g "Q4 "` | Q4 |

## 双向覆盖怎么核

1. 需求侧 → 断言侧：上表 17 行每行都写出至少一个断言编号，且该编号在 `04_rubric/rubric.json` 里存在。
2. 断言侧 → 需求侧：`04_rubric/rubric.json` 每条都带 `requirements` 字段，反查回上表的 R 编号，18 条无一落单。
3. 机器校验：`cd 03_reference && ./node_modules/.bin/tsx tools/check_rubric.ts`——需求行数（17）、断言落点文件存在性、用例编号存在性、三份 rubric 同源、双向覆盖，任一不满足即非零退出。

## 无浏览器复核（可复算）

不启浏览器也能把 18 条数值口径复核一遍（纯 node + tsx，读清洗后的数据与基线）：

```bash
cd 03_reference && TARGET=03_reference ./node_modules/.bin/tsx ../04_verifier/verify.ts
cd 03_reference && TARGET=alt1 ./node_modules/.bin/tsx ../04_verifier/verify.ts
```

