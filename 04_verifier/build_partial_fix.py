#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成 variants/partial_fix_d2：只修一处缺陷的「半修稿」（incomplete 反例）。

来源：02_starter（三处缺陷）+ 用 03_reference 的 src/agg/review.ts 覆盖 → 只修好 D2（超时判定 ≥），
D1（时区归日）与 D3（依从性 0 分当 1 分）仍在 → 期望 verify.ts 仍判 FAIL（Q1、Q3），exit 1。
用途：证明「改一半不算过」，与 02_starter（三处全错）、03_reference（全对）构成同一口径的梯度。

用法（在包根）：python3 04_verifier/build_partial_fix.py
"""
import io
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "02_starter")
REF = os.path.join(ROOT, "03_reference")
DST = os.path.join(ROOT, "variants", "partial_fix_d2")
SKIP_DIRS = {"node_modules", "dist", "test-results", "__pycache__"}
SKIP_FILES = {"results.json"}

README = """# variants/partial_fix_d2 · 半修稿（incomplete 反例）

`02_starter` 三处缺陷里**只修好 D2**（超时判定由「大于」改回「大于等于」，即用 `03_reference/src/agg/review.ts` 覆盖），
D1（去掉时区换算）与 D3（依从性 0 分占位当 1 分）仍在。

- 期望：`verify.ts` **仍判 FAIL、exit 1**。实测 `passed=15 failed=3`，失败项 = **F4、Q1、Q3**
  （F4 因 D1 时区错位连带：≥口径 1336 对基线 1326，比起手稿的 1323 还多 10 条；Q1 因 D3 依从均分 3.9647/3.9691 + D1 首复样本；Q3 因 D1 Top 8 与按日错位）。
- 用途：证明「改一半不算过」——判分看 18 条全绿，不看改了几处。
- 实测见 `verification-artifacts/matrix.json` 的 `variants/partial_fix_d2` 行与 `verification-artifacts/logs/verify_variants_partial_fix_d2.txt`。

复跑：

```bash
cd 03_reference && TARGET=variants/partial_fix_d2 ./node_modules/.bin/tsx ../04_verifier/verify.ts
```
"""


def main():
    if os.path.isdir(DST):
        shutil.rmtree(DST)
    shutil.copytree(SRC, DST, ignore=lambda d, names: [n for n in names
                                                       if n in SKIP_DIRS or n in SKIP_FILES
                                                       or n.endswith(".tsbuildinfo")])
    # 只修 D2：把参考实现的 review.ts 覆盖过来（D1/D3 都在 clean.ts，不动）
    rel = os.path.join("src", "agg", "review.ts")
    shutil.copyfile(os.path.join(REF, rel), os.path.join(DST, rel))
    io.open(os.path.join(DST, "README.md"), "w", encoding="utf-8").write(README)
    n = sum(len(f) for _, _, f in os.walk(DST))
    print("variants/partial_fix_d2 建好：只修 D2（review.ts 取自 03_reference），文件 %d 个" % n)
    return 0


if __name__ == "__main__":
    sys.exit(main())
