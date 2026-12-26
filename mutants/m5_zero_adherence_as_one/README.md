# M5 · 单点变异体

- 改动位置：`src/data/clean.ts`
- 改了什么：依从性 0 分占位值当 1 分计入，而不是视为未评分
- 预期被哪条断言抓到：Q1
- 复跑：在 `03_reference/` 下执行 `TARGET=mutants/m5_zero_adherence_as_one ./node_modules/.bin/tsx ../04_verifier/verify.ts`
  末行应打印 `SUMMARY ... failed>=1` 且退出码非 0 —— 变异体被杀才算 rubric 判得动。
