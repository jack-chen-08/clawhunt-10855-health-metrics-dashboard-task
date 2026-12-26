# variants/partial_fix_d2 · 半修稿（incomplete 反例）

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
