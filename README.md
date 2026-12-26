# 10855 · 健康指标复核看板（Visual Coding 数据看板 · 专家题包）

题干一句话：给一份含十类脏数据的体检复核流水（五张 CSV），做一个「总览／超时队列／健康管理师」三页看板，四个指标卡、两块图表、超时队列、四组筛选与地址栏同步，**全部数字从 CSV 现算、不许硬编码**；18 条 rubric 里 16 条自动判、2 条目检，并附一份写法完全不同的等价实现 `alt1/` 走同一套断言。

本包两种形态（同内容）：公开可读 Git 仓库 + 压缩包 `10855_健康指标题包.tar.gz`，均附 `evidence/sha256sums.txt`（包根 `sha256sum -c evidence/sha256sums.txt` 可验）。

## 首屏结论（2026-12-26 实测，证据在 `verification-artifacts/` 与 `evidence/`）

| 闸 | 结果 | 机读产物 |
|---|---|---|
| 十态一键矩阵（起手稿 + 参考解 + 等价实现 + 半修稿 + 6 变异体，每态 18 条断言） | **10/10 符合期望**（起手稿与半修稿各 15 passed / 3 failed，参考解与等价实现 18/18，六个变异体全被杀） | `verification-artifacts/matrix.json` + `logs/verify_*.txt` |
| 确定性自证（数据生成／基线重写／构建／判定 各跑两遍） | **5/5 两次逐字节一致** | `verification-artifacts/determinism.json` |
| 输入素材逐字节溯源（13 个文件 / 9,567,773 字节 / 5 张 CSV 行数 / 种子三处一致） | **SOURCES: PASS** | `02_input/source-manifest.json` |
| 干净目录复跑（无 node_modules、无 dist，`bash run.sh` 全套含两轮 `npm ci`） | **exit 0 · 18 段全绿 · RESULT: PASS** | `evidence/run_clean_clone.log`、`05_license/verify_log.txt` |
| 全包逐文件校验 | 478 个交付物文件 / 11.3 MB | `MANIFEST.json`、`evidence/sha256sums.txt` |

## 目录树

```
10855_健康指标题包/
├── README.md                        本文件：目录树、三步启动、自检命令、结论串说明
├── run.sh                           一条命令总闸（18 段）：数据复现→素材溯源→依赖→构建→基线→起手稿负例→rubric→18 条口径→用例→等价实现→逐项比对→许可证→确定性→十态矩阵
├── MANIFEST.json                    文件数、各目录文件数、CSV 行数、总字节量（478 文件 / 11.3 MB）
├── 01_requirement/                  【一 · 原始需求】
│   ├── 原始需求.md                    第一轮委托：三页、四张指标卡、两块图表、超时队列、筛选与导出
│   ├── 需求演进_第2轮.md              三条变更：复查异常率上卡、复核分档口径、按小时热力、本地时区归日
│   ├── 需求演进_第3轮.md              四条追加：管理师点选、地址栏可分享、两档响应式、两档时间预算
│   └── 验收口径.md                    17 条需求「原句—落点—断言」三列表（生成物），末尾写修改边界四条
├── 02_input/                        【二 · 输入素材】
│   ├── data/                        五张 CSV + 生成端事实（数据唯一真身）
│   │   ├── checks.csv                 个案主表 17,880 行、18 字段（含 53 行整行重复）
│   │   ├── staff.csv                  健康管理师档案 128 行、7 字段（含 10 名离职留档）
│   │   ├── check_events.csv           流转事件表 89,800 行、7 字段（复查异常证据在这里）
│   │   ├── review_rules.csv           复核规则 24 行（16 现行 + 8 作废，须按 note 前缀过滤）
│   │   ├── sites.csv                  体检站点 36 行、含时区字段
│   │   └── _generation_facts.json     生成端事实：脏数据笔数、渠道比例、双峰时段
│   ├── scripts/gen_data.py          固定种子 20260820 生成脚本，纯标准库，支持 --check 逐文件比 sha256
│   ├── docs/字段字典.md               五张表逐字段类型、单位、枚举、六个派生口径、清洗与日界规则
│   ├── docs/数据说明.md               生成方法、十类脏数据与处理口径、错字原值表、复算步骤
│   ├── design/                      三张参考稿（自绘标注稿，非截图）
│   │   ├── 总览页_1280.png            参考稿一：顶栏、指标卡、两块图表、色值栅格
│   │   ├── 超时队列_1280.png          参考稿二：队列表格、超时环节标签、异常等级色阶
│   │   ├── 768_排布.png               参考稿三：768 宽度两列指标卡与上下堆叠
│   │   └── make_design.py             参考稿生成脚本（matplotlib，色值逐值与 src/charts/palette.ts 相同）
│   └── source-manifest.json         素材指纹：13 个文件逐字节 sha256 + 5 张 CSV 行数 + 种子三处一致
├── 02_starter/                      【起手稿】参考解 + 三处单点口径缺陷（D1 时区 / D2 超时判定用「大于」/ D3 依从性 0 分当 1 分）
│                                     同一支 verify.ts 判它 → 15 passed / 3 failed（F4、Q1、Q3），exit 1
├── 03_reference/                    【三 · 参考成品】React + ECharts，数据层—聚合层—视图层—图表层四层
│   ├── src/data/{types,loadCsv,clean}.ts        类型、手写 CSV 解析、清洗（去重/坏行/时区/空值）
│   ├── src/agg/{kpi,trend,category,review,staff,filter}.ts   纯函数聚合（可单测、可复算）
│   ├── src/view/{Overview,Overdue,Staff,Filters,Export,State,EChart}.tsx   视图与导出 CSV
│   ├── src/charts/{lineSpec,barSpec,heatmapSpec,scatterSpec,palette}.ts     图表 option 与色板
│   ├── tests/{kpi,filters,overdue,layout}.spec.ts  Playwright 用例（16 条自动 rubric 的落点）
│   ├── tools/compute_kpi.ts                     从 CSV 复算基线并写盘，--check 逐键比对
│   ├── tools/check_rubric.ts                    校验 18 条 rubric 三面齐全、五字段齐全、同源
│   ├── kpi_baseline.json                        五组基线键：指标、Top 8、超时、按日、热力 + 清洗计数
│   ├── index.html / package.json / vite.config.ts / playwright.config.ts / tsconfig.json
│   └── scripts/run_tests.mjs                    测试总闸，末行打印 RESULT: PASS / RESULT: FAIL
├── alt1/                            等价实现：无 React、无 ECharts，Vanilla TS + 手写 SVG
│   ├── src/                         不共享 03_reference/src 任何代码（自写解析器、单遍哈希聚合、SVG 图表）
│   ├── tests/                       同一套用例的项目配置，跑同一份断言
│   └── kpi_baseline.json            同一份基线校验（相对误差 ≤ 0.5%）
├── 04_rubric/                       【四 · 验收 rubric】
│   ├── rubric.source.json             唯一真源：18 条（视觉 V1–V6、功能 F1–F8、定量 Q1–Q4）
│   ├── build_rubric.mjs               从真源生成 rubric.json / rubric.md / docs/RUBRIC.md
│   ├── build_requirement_map.py       从 01_requirement 逐字摘 R1–R17，生成 REQUIREMENT_MAP 与验收口径
│   └── rubric.json / rubric.md        生成物（结构化 / 完整版式）
├── 04_verifier/                     断言器、素材溯源与变异工具
│   ├── verify.ts                      18 条口径断言（纯 node+tsx、不启浏览器），末行 SUMMARY
│   ├── compare_alt1.ts                两套实现 24 项逐项比对，写 evidence/alt1_vs_ref.json
│   ├── verify_sources.py              02_input 逐字节溯源（--write 生成 / 默认核验，末行 SOURCES: PASS）
│   ├── determinism_check.py           确定性自证五条链路各跑两遍（末行 DETERMINISM 5/5）
│   ├── build_starter.py               由 03_reference 生成 02_starter（注入 D1/D2/D3，可幂等重跑）
│   ├── build_partial_fix.py           由 02_starter 生成 variants/partial_fix_d2（只修 D2 的半修稿）
│   ├── build_mutants.py / run_mutants.py   六个单点变异体的复制与跑法
│   └── generate_manifest.py           MANIFEST.json 与 evidence/sha256sums.txt 生成/校验
├── variants/                       半修稿（incomplete 反例）：`partial_fix_d2/` = 起手稿只修好 D2，D1/D3 仍在 → 仍判 FAIL（F4、Q1、Q3）
├── scripts/
│   ├── run_matrix.py                  十态一键矩阵 → verification-artifacts/matrix.json（末行 MATRIX 10/10）
│   └── clean_rerun.py                 干净目录复跑 → evidence/run_clean_clone.log + 05_license/verify_log.txt
├── verification-artifacts/          机读验收产物（矩阵与确定性自证）
│   ├── matrix.json                    十态 × 18 条断言的机器可读总表（all_ok=true）
│   ├── determinism.json               五条链路两次比对的指纹（all_ok=true）
│   └── logs/verify_<状态>.txt         十个状态各自的 verify.ts 完整输出
├── mutants/                         六个变异体（03_reference 的副本，各只改一处，每个都被至少一条断言抓到）
├── docs/                            三级文档
│   ├── RUBRIC.md                      之一：18 条判定方法与「等价实现同样必须通过」原则
│   ├── REQUIREMENT_MAP.md             之二：需求原句 → 落点 → 断言 的反查表
│   └── BLOCKING_CRITERIA.md           之三：六条一票否决项与排查顺序
├── 05_license/                      授权与依赖
│   ├── 授权说明.md                    逐件来源、授权原句（可训练可评测、可改写、可再发布）、红线自查
│   ├── 依赖许可证清单.md              依赖名称、版本、许可证三者齐全
│   ├── licenses_transitive.csv        逐包名称/许可证/仓库/原文文件
│   ├── licenses/                      82 份许可证原文
│   ├── collect_licenses.py            核验脚本（现扫 node_modules 生成，末行 LICENSE: PASS）
│   ├── licenses_check.log             许可证核验日志（逐包原文 + 允许清单 + 数据类包单列）
│   └── verify_log.txt                 ★干净目录复跑全量日志摘要（18 段命令 + 退出码 + 结论串）
└── evidence/                        留痕
    ├── mutants.json                   六个变异体的改动、失败断言、耗时（6/6 被杀）
    ├── alt1_vs_ref.json               两套实现 24 项逐项比对
    ├── verifier_mutants_*.txt         每个变异体的断言输出
    ├── run.log                        本机运行日志（bash run.sh --fast 产出，16 段）
    ├── run_clean_clone.log            干净目录（无 node_modules）bash run.sh 全套日志（18 段，exit 0）
    ├── 标书与实测差异.md               标书 §8.3 六变异体表与实际实测的逐条差异说明
    └── sha256sums.txt                 全包逐文件 sha256（不含本文件自身）
```

## 三步启动（参考成品）

```bash
# 1) 装依赖、构建（node 22 / npm 10 验证过）
cd 03_reference && npm ci && npm run build

# 2) 起预览（本机 4173 被占用时用 PORT 换端口；默认就是 4173）
PORT=4317 npm run preview

# 3) 浏览器打开 http://127.0.0.1:4317 ，控制台应零报错
```

等价实现同样的三步，目录换成 `alt1/`、端口换成 `PORT=4318`。

## 自检命令（四档，从快到全）

```bash
bash run.sh --fast        # 已装过依赖：不跑 npm ci，其余 16 段全跑（约 2–3 分钟）
bash run.sh               # 全套 18 段：含两轮 npm ci，最后末行 RESULT: PASS
bash run.sh --with-mutants# 另跑六个变异体逐例日志（evidence/mutants.json）
python3 05_license/collect_licenses.py   # 只核许可证，末行 LICENSE: PASS
```

单独跑某一段：

```bash
python3 02_input/scripts/gen_data.py --check          # 数据能否原样复现（逐文件 sha256）
python3 04_verifier/verify_sources.py                 # 输入素材逐字节溯源（末行 SOURCES: PASS）
cd 03_reference && npm run baseline:check             # 基线是不是 CSV 现算的
cd 03_reference && TARGET=02_starter ./node_modules/.bin/tsx ../04_verifier/verify.ts   # 起手稿：应 15/18、exit 1
cd 03_reference && npm run check:rubric               # rubric 同源 + 需求双向覆盖（末行 RUBRIC: PASS）
cd 03_reference && TARGET=03_reference ./node_modules/.bin/tsx ../04_verifier/verify.ts   # 18 条口径
cd 03_reference && PORT=4317 BASE_URL=http://127.0.0.1:4317 npm test                      # Playwright → RESULT: PASS
cd alt1        && TARGET=alt1 ./node_modules/.bin/tsx ../04_verifier/verify.ts            # 等价实现 18 条
cd 03_reference && ./node_modules/.bin/tsx ../04_verifier/compare_alt1.ts                 # 两套实现 24 项比对
python3 04_verifier/determinism_check.py             # 确定性自证（末行 DETERMINISM 5/5）
python3 scripts/run_matrix.py                        # 十态矩阵（末行 MATRIX 10/10，落 verification-artifacts/matrix.json）
python3 scripts/clean_rerun.py                       # 干净目录复跑并重写 verify_log.txt
python3 04_verifier/generate_manifest.py --check     # MANIFEST.json / sha256sums.txt 是否过期
```

## 十态矩阵实测（`verification-artifacts/matrix.json`）

| 态 | 期望 | exit | passed | failed | 失败断言 |
|---|---|---|---|---|---|
| `02_starter` | fail | 1 | 15 | 3 | F4（超时判定口径）、Q1（五张指标卡）、Q3（Top 8 与趋势） |
| `03_reference` | pass | 0 | 18 | 0 | — |
| `alt1` | pass | 0 | 18 | 0 | — |
| `variants/partial_fix_d2` | fail | 1 | 15 | 3 | F4（≥口径 1336 对 1326，被 D1 时区错位连带）、Q1、Q3 |
| `mutants/m1_first_review_uses_intervene` | fail | 1 | 17 | 1 | F4 |
| `mutants/m2_reflag_count_not_dedup` | fail | 1 | 16 | 2 | Q1、Q2 |
| `mutants/m3_no_timezone_convert` | fail | 1 | 16 | 2 | F4、Q3 |
| `mutants/m4_overdue_uses_gt` | fail | 1 | 17 | 1 | F4 |
| `mutants/m5_zero_adherence_as_one` | fail | 1 | 17 | 1 | Q1 |
| `mutants/m6_unstable_tie_order` | fail | 1 | 17 | 1 | F5 |

判定口径：`expect=pass` 的态必须 `exit 0` 且 `failed=0`；`expect=fail` 的态必须 `exit≠0` 且 `failed≥1`。变异体的「预期失败断言 vs 实测失败断言」差异说明见 `evidence/标书与实测差异.md`。

## 结论串说明（看到这些才算过）

| 串 | 出处 | 含义 |
|---|---|---|
| `RESULT: PASS` | `run.sh`（末行）／`scripts/run_tests.mjs`（末行） | 该段全部通过；`RESULT: FAIL` 时非零退出并打印首个失败步骤或断言编号 |
| `SUMMARY target=… passed=18 failed=0 total=18` | `04_verifier/verify.ts` 末行 | 18 条口径断言全过（`target` 可为 `02_starter`／`03_reference`／`alt1`／`mutants/…`） |
| `SOURCES: PASS` | `04_verifier/verify_sources.py` 末行 | 02_input 素材逐字节、CSV 行数、种子三层与 `source-manifest.json` 一致 |
| `baseline:check OK — 七组键与 CSV 复算逐键一致` | `tools/compute_kpi.ts --check` | 基线不是手写常量 |
| `RUBRIC: PASS` | `tools/check_rubric.ts` | 18 条五字段齐全、视觉 6／功能 8／定量 4、自动 16／目检 2、需求双向覆盖 |
| `LICENSE: PASS` | `05_license/collect_licenses.py` | 逐包原文齐全、无不在允许清单内的许可证 |
| `DETERMINISM 5/5 条链路两次一致 all_ok=True` | `04_verifier/determinism_check.py` 末行 | 数据生成／基线重写／构建／判定两次逐字节一致 |
| `MATRIX 10/10 例符合期望 all_ok=True` | `scripts/run_matrix.py` 末行 | 十态全部符合期望（见上表） |

## 判定与门槛

- 18 条 rubric：视觉 6（V1–V6）／功能 8（F1–F8）／定量 4（Q1–Q4）；**自动 16 条、目检 2 条**（V2 字阶与主色、V4 768 宽度排布）。详见 `docs/RUBRIC.md`，目检两条按 `02_input/design/` 三张参考稿核。
- 等价实现 `alt1/` **必须同样过 18 条**：rubric 判结果不判写法。
- 六条一票否决项见 `docs/BLOCKING_CRITERIA.md`：去重、时区归日、超时用 ≥、复查异常按次数累加、并列排序不稳、控制台报错。
- 量化阈值：`alt1` 与参考实现的比率与均分相对误差 ≤ 0.5%（浮点统一保留一位小数后再比）。

## 数据与授权

- 数据全部合成（种子 20260820，区间 2026-08-20 至 2026-11-13），站点与人员编号虚构，**无真实生产数据与个人信息**；十类脏数据与处理口径见 `02_input/docs/数据说明.md`。
- 授权：本包自产物料（需求、数据、参考稿、代码、rubric）双许可 CC BY 4.0 / MIT，**可用于模型训练与评测、允许改写加工与再发布**；第三方依赖按各自原许可证，原文在 `05_license/licenses/`。详见 `05_license/授权说明.md`。
- 与标书 §6.5 的两处行数差异（标书写 `staff.csv` 154 行、`sites.csv` 57 行）系笔误，实际为 128 行 / 36 行，以 `02_input/data/_generation_facts.json` 为准。
