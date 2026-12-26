#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""需求落点表生成器：从 01_requirement 四份文档逐字摘录 R1–R17 原句，配上实现落点、
校验命令与 rubric 断言编号，写出 docs/REQUIREMENT_MAP.md 与 01_requirement/验收口径.md。

用法：
  python3 04_rubric/build_requirement_map.py           # 生成两份文件
  python3 04_rubric/build_requirement_map.py --check   # 只比不写，不一致非零退出

改动 01_requirement/*.md 里的 R 原句后必须重跑本脚本，否则两份落点表会与需求原文脱节。
"""
import io
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PACK = os.path.abspath(os.path.join(HERE, ".."))
REQ_DIR = os.path.join(PACK, "01_requirement")
DOCS_DIR = os.path.join(PACK, "docs")

REQ_FILES = [
    ("第一轮", "原始需求.md"),
    ("第二轮", "需求演进_第2轮.md"),
    ("第三轮", "需求演进_第3轮.md"),
]

# R# -> (实现落点, 校验命令, rubric 断言编号, 补充说明)
LANDING = {
    "R1": (
        "03_reference/src/view/Overview.tsx（KPI 卡区，顺序常量 KPIS）· src/agg/kpi.ts#computeKpis",
        "cd 03_reference && ./node_modules/.bin/playwright test tests/layout.spec.ts -g \"V1 \"",
        ["V1", "Q1"],
        "卡顺序 readKpiOrder()；卡片 DOM: [data-testid=kpi-card]",
    ),
    "R2": (
        "03_reference/src/charts/palette.ts（PALETTE / FONT_BODY / FONT_METRIC）· src/styles.css（:root 变量）",
        "cd 03_reference && ./node_modules/.bin/playwright test tests/layout.spec.ts -g \"V1 \"",
        ["V1", "V2"],
        "目检项：与 02_input/design/总览页_1280.png 逐项比对字号与三处色值",
    ),
    "R3": (
        "03_reference/src/agg/trend.ts#dailyCounts · src/agg/category.ts#top8 · src/charts/lineSpec.ts · src/charts/barSpec.ts",
        "cd 03_reference && ./node_modules/.bin/playwright test tests/layout.spec.ts -g \"V3 \"",
        ["V3", "Q3"],
        "Top 8 + 其他；并列按分类名升序 compareName()",
    ),
    "R4": (
        "03_reference/src/agg/review.ts#buildOverdueQueue / OVERDUE_COLUMNS / overdueSummary · src/view/Overdue.tsx",
        "cd 03_reference && ./node_modules/.bin/playwright test tests/layout.spec.ts -g \"V6 \"",
        ["V6", "F1"],
        "表头 sticky；等级与环节色块取自 PALETTE.severity / PALETTE.segment；小字条数占比取自 overdueSummary()",
    ),
    "R5": (
        "03_reference/src/agg/review.ts#buildOverdueQueue（排序键：超时用时降序 → 个案编号升序）",
        "cd 03_reference && ./node_modules/.bin/playwright test tests/overdue.spec.ts -g \"F5 \"",
        ["F5"],
        "本数据集 265 组并列、772 处相邻并列，全量比对",
    ),
    "R6": (
        "03_reference/src/agg/staff.ts#shiftPassRates / staffPoints · src/charts/barSpec.ts · src/charts/scatterSpec.ts",
        "cd 03_reference && ./node_modules/.bin/playwright test tests/filters.spec.ts -g \"F8 \"",
        ["F8"],
        "散点横轴为当日归档条数，纵轴为依从性均分，点大小为个案量，点颜色为复核班组",
    ),
    "R7": (
        "03_reference/src/agg/filter.ts#resolveWindow（7d / 30d / custom）· src/view/Filters.tsx · src/view/State.tsx",
        "cd 03_reference && ./node_modules/.bin/playwright test tests/layout.spec.ts -g \"V5 \"",
        ["V5", "F2"],
        "非法区间不渲染图表，提示文案见 State.tsx",
    ),
    "R8": (
        "03_reference/src/agg/filter.ts#applyFilters · src/view/App state #filterState（单一 FilterState 入口）",
        "cd 03_reference && ./node_modules/.bin/playwright test tests/filters.spec.ts -g \"F1 \"",
        ["F1", "F3"],
        "四组筛选收敛到一个 FilterState，六处消费同一对象",
    ),
    "R9": (
        "03_reference/src/view/Export.tsx · src/agg/review.ts#overdueToMatrix",
        "cd 03_reference && ./node_modules/.bin/playwright test tests/filters.spec.ts -g \"F7 \"",
        ["F7"],
        "文件名 超时队列_<起>_<止>_<渠道>_<大类>_<等级>.csv",
    ),
    "R10": (
        "03_reference/src/agg/kpi.ts#computeKpis（reflagged / archived 两分量）· src/data/clean.ts#applyReflagFromEvents",
        "cd 03_reference && ./node_modules/.bin/playwright test tests/kpi.spec.ts -g \"Q2 \"",
        ["Q2"],
        "事件优先于字段：38 条只在事件表里；分子按个案去重",
    ),
    "R11": (
        "03_reference/src/agg/kpi.ts#indexRules / isFirstReviewPass / isIntervenePass · src/agg/review.ts#judgeOverdue",
        "cd 03_reference && ./node_modules/.bin/playwright test tests/overdue.spec.ts -g \"F4 \"",
        ["F4", "Q1"],
        "严格小于：minutes < limit；等于时限的 16 条判为超时",
    ),
    "R12": (
        "03_reference/src/agg/trend.ts#heatMatrix / heatShare · src/charts/heatmapSpec.ts",
        "cd 03_reference && ./node_modules/.bin/playwright test tests/layout.spec.ts -g \"V3 \"",
        ["V3"],
        "7×24 矩阵；热力卡 grid-area: heat，在折线下方同宽",
    ),
    "R13": (
        "03_reference/src/data/clean.ts#normalizeCreated / dayOfWall（站点时区换算，仅 44 行 UTC 原文走换算分支）",
        "cd 03_reference && ./node_modules/.bin/playwright test tests/kpi.spec.ts -g \"Q3 \"",
        ["Q3"],
        "归日一律取 created_at 本地日期，不调用 toISOString()",
    ),
    "R14": (
        "03_reference/src/agg/staff.ts#recentCasesOf · src/view/Staff.tsx（点选状态仅存组件内 state）",
        "cd 03_reference && ./node_modules/.bin/playwright test tests/filters.spec.ts -g \"F8 \"",
        ["F8"],
        "最近 10 条：创建时间降序、同刻按个案编号升序；点选不写地址栏",
    ),
    "R15": (
        "03_reference/src/agg/filter.ts#defaultFilters · src/view/Filters.tsx（地址栏 hash 查询串双向绑定）",
        "cd 03_reference && ./node_modules/.bin/playwright test tests/filters.spec.ts -g \"F6 \"",
        ["F6"],
        "参数名 range / from / to / channel / category / severity；页签写在 #/ 之后",
    ),
    "R16": (
        "03_reference/src/styles.css（两档媒体查询：.kpi-row / .chart-grid / .staff-grid 断点 900px）",
        "cd 03_reference && ./node_modules/.bin/playwright test tests/layout.spec.ts -g \"V4 \"",
        ["V4"],
        "目检项：与 02_input/design/768_排布.png 比对；量测 document.scrollWidth ≤ innerWidth",
    ),
    "R17": (
        "03_reference/scripts/run_tests.mjs · tests/kpi.spec.ts 用例 Q4（冷启动一次测首屏、改一次渠道测重绘）",
        "cd 03_reference && ./node_modules/.bin/playwright test tests/kpi.spec.ts -g \"Q4 \"",
        ["Q4"],
        "首屏 ≤2500ms、重绘 ≤500ms、筛选期间不重发 /data 请求、控制台零报错",
    ),
}

ROW_RE = re.compile(r"^\s*(\d+)\.\s+\*\*R(\d+)\*\*\s+(.+?)\s*$")


def collect():
    rows = {}
    for round_name, fname in REQ_FILES:
        path = os.path.join(REQ_DIR, fname)
        with io.open(path, encoding="utf-8") as fh:
            for line in fh:
                m = ROW_RE.match(line)
                if not m:
                    continue
                num, rid, sentence = m.group(1), "R" + m.group(2), m.group(3)
                if int(num) != int(m.group(2)):
                    raise SystemExit("需求编号与列表序号不一致：%s 第 %s 条写的是 R%s" % (fname, num, m.group(2)))
                if rid in rows:
                    raise SystemExit("需求编号重复：%s" % rid)
                rows[rid] = (round_name, sentence, fname)
    missing = [r for r in LANDING if r not in rows]
    extra = [r for r in rows if r not in LANDING]
    if missing:
        raise SystemExit("01_requirement 里缺需求：%s" % "、".join(sorted(missing, key=lambda s: int(s[1:]))))
    if extra:
        raise SystemExit("01_requirement 里多出未登记的编号：%s" % "、".join(extra))
    return rows


def build_map_md(rows):
    out = []
    out.append("# 需求落点表（需求 ↔ 实现 ↔ 断言 双向覆盖）")
    out.append("")
    out.append("本文件由 `04_rubric/build_requirement_map.py` 从 `01_requirement/` 四份文档**逐字摘录**生成，"
               "左列原句与需求文档一字不差；改动原句必须重跑生成器，否则 `03_reference/tools/check_rubric.ts` 的双向覆盖校验会失败。")
    out.append("")
    out.append("读法：一行一条需求。中列是实现落点（文件 · 函数），右列是可自动化断言的编号（与 `04_rubric/rubric.json` 的 id 一一对应）；"
               "标「目检」的两条由评审按参考稿比对，其余 16 条都有可执行断言与校验命令。")
    out.append("")
    out.append("| 编号 | 轮次 | 需求原句（逐字摘录） | 实现落点（文件 · 函数） | 校验命令 | 断言编号 |")
    out.append("|---|---|---|---|---|---|")
    for rid in sorted(rows, key=lambda s: int(s[1:])):
        round_name, sentence, _fname = rows[rid]
        landing, cmd, ids, _note = LANDING[rid]
        out.append("| %s | %s | %s | %s | `%s` | %s |" % (rid, round_name, sentence, landing, cmd, "、".join(ids)))
    out.append("")
    out.append("## 双向覆盖怎么核")
    out.append("")
    out.append("1. 需求侧 → 断言侧：上表 17 行每行都写出至少一个断言编号，且该编号在 `04_rubric/rubric.json` 里存在。")
    out.append("2. 断言侧 → 需求侧：`04_rubric/rubric.json` 每条都带 `requirements` 字段，反查回上表的 R 编号，18 条无一落单。")
    out.append("3. 机器校验：`cd 03_reference && ./node_modules/.bin/tsx tools/check_rubric.ts`——需求行数（17）、"
               "断言落点文件存在性、用例编号存在性、三份 rubric 同源、双向覆盖，任一不满足即非零退出。")
    out.append("")
    out.append("## 无浏览器复核（可复算）")
    out.append("")
    out.append("不启浏览器也能把 18 条数值口径复核一遍（纯 node + tsx，读清洗后的数据与基线）：")
    out.append("")
    out.append("```bash")
    out.append("cd 03_reference && TARGET=03_reference ./node_modules/.bin/tsx ../04_verifier/verify.ts")
    out.append("cd 03_reference && TARGET=alt1 ./node_modules/.bin/tsx ../04_verifier/verify.ts")
    out.append("```")
    out.append("")
    return "\n".join(out) + "\n"


ACCEPTANCE_HEAD = """# 验收口径（三轮十七条收拢）

本文件把三轮需求压成一张表，并在表后钉死三件评审要用到的口径：目检项取值、需求边界、改动边界。
`docs/REQUIREMENT_MAP.md` 是同一张表的机器校验版（带校验命令与双向覆盖说明），两份由同一个生成器
`04_rubric/build_requirement_map.py` 从 `01_requirement/` 四份文档逐字摘录产出，原句不会漂移。

## 一、三轮各定了什么

- 第一轮定「有什么页面」：三页、指标卡、两块图表、超时队列、班次与健康管理师页（R1–R9）。
- 第二轮定「指标怎么算」：复查异常率上第五张卡、复核规则按服务线 × 异常等级分档且一律严格小于、按小时热力、本地时区归日（R10–R13）。
- 第三轮定「交互与性能怎么算达标」：散点点选、地址栏可分享、两档响应式、首屏与重绘预算（R14–R17）。

## 二、十七条落点总表

| 编号 | 轮次 | 需求原句（逐字摘录） | 实现落点（文件 · 函数） | 断言编号 |
|---|---|---|---|---|
"""

ACCEPTANCE_TAIL = """
## 三、目检项（18 条中 2 条，其余 16 条可自动判定）

| 编号 | 目检对象 | 参考稿 | 判据取值 |
|---|---|---|---|
| V2 | 字阶与主色 | `02_input/design/总览页_1280.png` | 指标数值 28 像素、正文 14 像素；页面底色 `#FDF8F4`、卡片底色 `#FFFFFF`、强调色 `#E2703A`；不得出现暗色底或冷青灰主色 |
| V4 | 768 宽度排布 | `02_input/design/768_排布.png` | 指标卡两列、图表上下堆叠、散点与抽屉上下排布；`document.documentElement.scrollWidth == window.innerWidth`；超时队列容器自身可横向滑动且列不截断 |

目检项的色值同时写进 `03_reference/src/charts/palette.ts`，与参考稿同源；计算样式（`getComputedStyle`）可作附证，但判定以参考稿目检为准。

## 四、需求边界（做与不做）

1. 数据只覆盖 86 个自然日（2026-08-20 至 2026-11-13）；超出范围的日期筛选提示不可用，不画空图。
2. 纯前端只读分析工具：不做个案写入、不做权限登录、不做实时推送、不含排班优化建议。
3. 脏数据处理逐条写在 `02_input/docs/数据说明.md`，口径写在 `02_input/docs/字段字典.md`；正文不另算。

## 五、改动边界（四条）

1. **免费改**：口径含糊处（如「等于时限是否算超时」）由承接方自行钉死并写进文档，不另收费。
2. **协商改**：需要改指标口径、增删页面、换数据源，先出书面变更说明再动手。
3. **不做**：写入/登录/推送/排班优化建议，以及任何需要后端与数据库的能力，一期不做。
4. **改动留痕**：任何改动都要重跑八步自检（生成数据 → 复算基线 → 建 rubric → 跑断言 → 跑变异体 → 跑 alt1 比对 → 干净环境复跑 → 落 `evidence/` 新日志），并在 `evidence/` 留新日志；不留痕的改动视为未做。

## 六、三条风险与应对

| 风险 | 应对 |
|---|---|
| 基线漂移（有人改了数据或脚本后基线没同步） | `kpi_baseline.json` 由 `tools/compute_kpi.ts` 从 CSV 复算生成，不是手写常量；`npm run baseline:check` 不一致即非零退出；`evidence/sha256sums.txt` 给每份文件指纹 |
| 等价实现数值不一致 | 与参考实现/基线比对的定量项按「计数必须相等、比率与均分相对误差 ≤0.5%（先统一保留一位小数再比）」判定；`evidence/alt1_vs_ref.json` 记 24 项逐项结果 |
| 评审机较慢导致性能预算不达标 | 预算只在本机预构建 + 本地 preview 下测，冷启动一次、从打开测到可交互；测量口径写进 R17 与 rubric Q4，另机复测需在验收记录里写明机器规格 |

## 七、一票否决项

六条一票否决项（去重、时区、大于等于、复查异常率按次数累加、并列排序不稳定、控制台报错）写在 `docs/BLOCKING_CRITERIA.md`；任一条命中即整包不通过，不论 rubric 得分。
"""


def build_acceptance_md(rows):
    out = [ACCEPTANCE_HEAD]
    for rid in sorted(rows, key=lambda s: int(s[1:])):
        round_name, sentence, _f = rows[rid]
        landing, _cmd, ids, _note = LANDING[rid]
        out.append("| %s | %s | %s | %s | %s |" % (rid, round_name, sentence, landing, "、".join(ids)))
    out.append(ACCEPTANCE_TAIL)
    return "".join(out)


def main():
    check = "--check" in sys.argv
    rows = collect()
    targets = {
        os.path.join(DOCS_DIR, "REQUIREMENT_MAP.md"): build_map_md(rows),
        os.path.join(REQ_DIR, "验收口径.md"): build_acceptance_md(rows),
    }
    bad = 0
    for path, text in targets.items():
        old = io.open(path, encoding="utf-8").read() if os.path.exists(path) else None
        if check:
            if old != text:
                print("不一致：%s" % os.path.relpath(path, PACK))
                bad += 1
            continue
        with io.open(path, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(text)
        print("写出 %s（%d 字节，%d 行需求）" % (os.path.relpath(path, PACK), len(text.encode("utf-8")), len(rows)))
    if check:
        if bad:
            print("落点表与需求原文不同步，重跑：python3 04_rubric/build_requirement_map.py")
            raise SystemExit(1)
        print("落点表同源：docs/REQUIREMENT_MAP.md 与 01_requirement/验收口径.md 均为最新")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
