// 测试总闸：跑完整套 Playwright，末行打印 RESULT: PASS / RESULT: FAIL <exit>。
// 用法：npm test           （默认 http://127.0.0.1:4173）
//       PORT=4317 BASE_URL=http://127.0.0.1:4317 npm test   （换端口）
import { spawnSync } from 'node:child_process';

const args = ['test', ...process.argv.slice(2)];
const r = spawnSync('./node_modules/.bin/playwright', args, { stdio: ['ignore', 'inherit', 'inherit'], env: process.env });
const code = r.status ?? 1;
console.log(code === 0 ? 'RESULT: PASS' : `RESULT: FAIL exit=${code}`);
process.exit(code);
