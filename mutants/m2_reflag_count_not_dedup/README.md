# M2 · 单点变异体

- 改动位置：`src/agg/kpi.ts`
- 改了什么：复查异常率分子按复查异常次数累加，而不是按个案去重
- 预期被哪条断言抓到：Q2
- 复跑：在 `03_reference/` 下执行 `TARGET=mutants/m2_reflag_count_not_dedup ./node_modules/.bin/tsx ../04_verifier/verify.ts`
  末行应打印 `SUMMARY ... failed>=1` 且退出码非 0 —— 变异体被杀才算 rubric 判得动。
