// 测试总闸（等价实现自带一份）：跑完 16 条自动化用例，末行打印 RESULT: PASS / RESULT: FAIL <exit>。
// 用法：npm test                         （默认 http://127.0.0.1:4173）
//       PORT=4318 BASE_URL=http://127.0.0.1:4318 npm test
import { spawnSync } from 'node:child_process';

const run = spawnSync('./node_modules/.bin/playwright', ['test', ...process.argv.slice(2)], {
  stdio: ['ignore', 'inherit', 'inherit'],
  env: process.env,
});
const code = typeof run.status === 'number' ? run.status : 1;
console.log(code === 0 ? 'RESULT: PASS' : `RESULT: FAIL exit=${code}`);
process.exit(code);
