# M3 · 单点变异体

- 改动位置：`src/data/clean.ts`
- 改了什么：去掉时区换算：带 Z 后缀的时间戳直接按 UTC 挂钟时间入库（44 行归日错位）
- 预期被哪条断言抓到：Q1、Q2、Q3
- 复跑：在 `03_reference/` 下执行 `TARGET=mutants/m3_no_timezone_convert ./node_modules/.bin/tsx ../04_verifier/verify.ts`
  末行应打印 `SUMMARY ... failed>=1` 且退出码非 0 —— 变异体被杀才算 rubric 判得动。
