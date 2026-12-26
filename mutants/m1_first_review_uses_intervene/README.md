# M1 · 单点变异体

- 改动位置：`src/agg/review.ts`
- 改了什么：超时判定里首次复核用时误用 intervened_at − created_at（应为 first_review_at − created_at）
- 预期被哪条断言抓到：F4
- 复跑：在 `03_reference/` 下执行 `TARGET=mutants/m1_first_review_uses_intervene ./node_modules/.bin/tsx ../04_verifier/verify.ts`
  末行应打印 `SUMMARY ... failed>=1` 且退出码非 0 —— 变异体被杀才算 rubric 判得动。
