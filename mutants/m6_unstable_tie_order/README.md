# M6 · 单点变异体

- 改动位置：`src/agg/review.ts`
- 改了什么：超时队列并列时不再按个案编号升序（只留主序，并列顺序随输入顺序漂移）
- 预期被哪条断言抓到：F5
- 复跑：在 `03_reference/` 下执行 `TARGET=mutants/m6_unstable_tie_order ./node_modules/.bin/tsx ../04_verifier/verify.ts`
  末行应打印 `SUMMARY ... failed>=1` 且退出码非 0 —— 变异体被杀才算 rubric 判得动。
