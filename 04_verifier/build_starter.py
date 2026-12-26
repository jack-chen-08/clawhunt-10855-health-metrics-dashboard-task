#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成 02_starter（起手稿）：03_reference 全量 + 三处单点口径缺陷。

用法（在包根）：python3 04_verifier/build_starter.py
幂等：每次先删再建；不写 03_reference，只读它。

三处缺陷取自 mutants 里已实测的同一处改动（改前起点 = 三处口径都还没写对）：
  D1  src/data/clean.ts  去掉时区换算（带 Z 时间戳按 UTC 挂钟时间入库）→ M3 同一处
  D2  src/agg/review.ts  超时判定改用「大于」（等于时限不算超时）      → M4 同一处
  D3  src/data/clean.ts  依从性 0 分占位值当 1 分计入                 → M5 同一处

期望：TARGET=02_starter 跑 04_verifier/verify.ts → exit 1（至少一条 FAIL）。
"""
import io
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF = os.path.join(ROOT, "03_reference")
DEST = os.path.join(ROOT, "02_starter")

IGN = shutil.ignore_patterns(
    "node_modules", "dist", "test-results", "tsconfig.tsbuildinfo", "results.json", "*.bak"
)

# (文件, 原串, 新串, 一句话)
DEFECTS = [
    (
        "src/data/clean.ts",
        "    return { value: formatWall(parseWall(raw) + off * 60_000), converted: true };",
        "    return { value: raw.slice(0, 19), converted: true };",
        "D1 去掉时区换算：带 Z 后缀的时间戳直接按 UTC 挂钟时间入库（应按所在城市时区换成本地挂钟时间）",
    ),
    (
        "src/agg/review.ts",
        "  if (fm !== null && fm >= rule.first_review_limit_min) {",
        "  if (fm !== null && fm > rule.first_review_limit_min) {",
        "D2 超时判定改用「大于」：等于时限的个案漏出队列（需求钉死严格小于为达标，等于算超时）",
    ),
    (
        "src/data/clean.ts",
        "      adherenceZero += 1;\n      adherence = null;",
        "      adherenceZero += 1;\n      adherence = 1;",
        "D3 依从性 0 分占位值当 1 分计入（0 分是「未评分」占位，应清成空值）",
    ),
]

README = """# 02_starter · 起手稿（改前起点）

`02_starter/` = `03_reference/` 全量 + 三处单点口径缺陷，作为「出题后的改前起点」与突变体基线：
评审可拿它与 `03_reference/` 做 diff，一眼看到要改的三处，并亲眼看到断言在改前是红的。

| 编号 | 位置 | 缺陷 | 应由哪些断言判红 |
|---|---|---|---|
| D1 | `src/data/clean.ts` | 去掉时区换算，带 `Z` 的时间戳按 UTC 挂钟时间入库（44 行归日错位） | Q1、Q2、Q3 |
| D2 | `src/agg/review.ts` | 超时判定用「大于」：等于时限不算超时 | F4 |
| D3 | `src/data/clean.ts` | 依从性 0 分占位值当 1 分计入 | Q1 |

复跑（在 `03_reference/` 下执行，等价实现 `alt1/` 也能跑同一条）：

```bash
cd 03_reference && TARGET=02_starter ./node_modules/.bin/tsx ../04_verifier/verify.ts
# 期望 exit 1，末行 SUMMARY target=02_starter passed=<N> failed=<M> total=18
```

二进制运行方式与 `03_reference/` 相同（`npm ci && npm run build && npm run preview`），
缺陷只是口径写错，页面照样打得开；`npm test` 会因为这些口径断言而红。
"""


def main() -> int:
    if not os.path.isdir(REF):
        print("找不到 03_reference", file=sys.stderr)
        return 1
    if os.path.isdir(DEST):
        shutil.rmtree(DEST)
    shutil.copytree(REF, DEST, ignore=IGN)
    for rel, old, new, _why in DEFECTS:
        path = os.path.join(DEST, rel)
        text = io.open(path, encoding="utf-8").read()
        if text.count(old) != 1:
            print("× 在 %s 里找不到唯一匹配：%s" % (rel, old[:60]), file=sys.stderr)
            return 1
        io.open(path, "w", encoding="utf-8").write(text.replace(old, new))
        print("注入缺陷 %s -> %s" % (rel, _why.split("：", 1)[0]))
    io.open(os.path.join(DEST, "README.md"), "w", encoding="utf-8").write(README)
    print("02_starter 建好：%d 处缺陷" % len(DEFECTS))
    return 0


if __name__ == "__main__":
    sys.exit(main())
