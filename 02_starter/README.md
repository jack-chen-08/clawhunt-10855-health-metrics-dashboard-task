# 02_starter · 起手稿（改前起点）

`02_starter/` = `03_reference/` 全量 + 三处单点口径缺陷，作为「出题后的改前起点」与突变体基线：
评审可拿它与 `03_reference/` 做 diff，一眼看到要改的三处，并亲眼看到断言在改前是红的。

| 编号 | 位置 | 缺陷 | 设计预估 | 本包实测（`verification-artifacts/matrix.json`） |
|---|---|---|---|---|
| D1 | `src/data/clean.ts` | 去掉时区换算，带 `Z` 的时间戳按 UTC 挂钟时间入库（44 行归日错位） | Q1、Q2、Q3 | **Q3**（Top 8 首位 / 逐日合计错位，并经 F4 的首复时限边界连带判红） |
| D2 | `src/agg/review.ts` | 超时判定用「大于」：等于时限不算超时 | F4 | **F4**（≥口径 1323 对基线 1326，等于时限 16 条漏出队列） |
| D3 | `src/data/clean.ts` | 依从性 0 分占位值当 1 分计入 | Q1 | **Q1**（依从 3.9647 对基线 3.9691） |

三条缺陷叠加后实测 `SUMMARY target=02_starter passed=15 failed=3 total=18`，失败项 = **F4、Q1、Q3**，exit 1。
（`F4`/`Q1`/`Q3` 的实测明细见 `verification-artifacts/logs/verify_02_starter.txt`。）

复跑（在 `03_reference/` 下执行，等价实现 `alt1/` 也能跑同一条）：

```bash
cd 03_reference && TARGET=02_starter ./node_modules/.bin/tsx ../04_verifier/verify.ts
# 期望 exit 1，末行 SUMMARY target=02_starter passed=<N> failed=<M> total=18
```

二进制运行方式与 `03_reference/` 相同（`npm ci && npm run build && npm run preview`），
缺陷只是口径写错，页面照样打得开；`npm test` 会因为这些口径断言而红。
