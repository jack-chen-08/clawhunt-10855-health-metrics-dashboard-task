#!/usr/bin/env node
// 18 条 rubric 的同源生成器：读 04_rubric/rubric.source.json，同一趟写出
//   04_rubric/rubric.json  ·  04_rubric/rubric.md  ·  docs/RUBRIC.md
// 三个产出文件不许手改：改一处就要重跑本脚本，否则 check_rubric.ts 会报不一致。
// 用法：node 04_rubric/build_rubric.mjs [--check]   （--check 只比对不写盘，不一致退出码 1）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const SRC = path.join(HERE, 'rubric.source.json');

const source = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const items = source.items;
const DIMS = ['视觉', '功能', '定量'];

const byDim = Object.fromEntries(DIMS.map((d) => [d, items.filter((i) => i.dimension === d)]));
const modeCount = items.reduce((acc, i) => {
  acc[i.mode] = (acc[i.mode] ?? 0) + 1;
  return acc;
}, {});

// ---------- rubric.json ----------
const rubricJson = {
  schema: 'health-metric-dashboard/rubric@1',
  generated_by: '04_rubric/build_rubric.mjs',
  source: '04_rubric/rubric.source.json',
  dataset_seed: source.dataset_seed,
  total: items.length,
  counts: Object.fromEntries(DIMS.map((d) => [d, byDim[d].length])),
  modes: modeCount,
  dimensions: DIMS,
  fields: ['id', 'dimension', 'title', 'method', 'expected', 'pass'],
  items: items.map((i) => ({
    id: i.id,
    dimension: i.dimension,
    title: i.title,
    method: i.method,
    expected: i.expected,
    pass: i.pass,
    mode: i.mode,
    assertion: i.assertion,
    requirements: i.requirements,
  })),
};

// ---------- 共用片段 ----------
function itemTable(list) {
  const lines = [
    '| 编号 | 条目 | 判定方法 | 期望值 | 通过条件 | 方式 |',
    '|---|---|---|---|---|---|',
  ];
  for (const i of list) {
    lines.push(`| ${i.id} | ${i.title} | ${i.method} | ${i.expected} | ${i.pass} | ${i.mode} |`);
  }
  return lines.join('\n');
}

function itemBlock(i) {
  return [
    `### ${i.id} ${i.title}`,
    '',
    `- 编号：${i.id}`,
    `- 维度：${i.dimension}`,
    `- 判定方法：${i.method}`,
    `- 期望值：${i.expected}`,
    `- 通过条件：${i.pass}`,
    `- 判定方式：${i.mode}`,
    `- 断言落点：${i.assertion}`,
    `- 需求反查：${i.requirements.join('、')}`,
    '',
  ].join('\n');
}

const summary = `共 ${items.length} 条：视觉 ${byDim['视觉'].length} 条、功能 ${byDim['功能'].length} 条、定量 ${byDim['定量'].length} 条；`
  + `其中可自动化 ${modeCount['自动'] ?? 0} 条（Playwright 用例与基线比对），目检 ${modeCount['目检'] ?? 0} 条（V2 字阶与主色、V4 768 宽度排布）。`;

// ---------- 04_rubric/rubric.md ----------
const rubricMd = `# 验收 rubric（18 条 · 机器可读副本见同目录 rubric.json）

> 本文件与 \`04_rubric/rubric.json\`、\`docs/RUBRIC.md\` 由 \`04_rubric/build_rubric.mjs\` 同一趟生成，
> 真源是 \`04_rubric/rubric.source.json\`。三份文件不许手改；改一条就重跑生成脚本，
> \`tsx tools/check_rubric.ts\` 会逐字段校验三份是否同源。

${summary}

判定结果只有「是」与「否」，不设「基本达标」。任一条判否即整题不达标；六条一票否决项见 \`docs/BLOCKING_CRITERIA.md\`。

## 视觉（${byDim['视觉'].length} 条）

${itemTable(byDim['视觉'])}

## 功能（${byDim['功能'].length} 条）

${itemTable(byDim['功能'])}

## 定量（${byDim['定量'].length} 条）

${itemTable(byDim['定量'])}

## 逐条五字段

${items.map(itemBlock).join('\n')}
`;

// ---------- docs/RUBRIC.md ----------
const rubricDoc = `# 验收 rubric（18 条完整版）

## 判定原则（先读这一条）

**等价实现同样必须通过。** 任何按三轮需求实现、并使本文 18 条判定全部命中「是」的写法都算达标，
无论它用不用 React、用不用 ECharts、用不用 Vite、文件叫什么名字。评审不得以「与参考成品写法不同」
「没按参考的组件拆分」为由判否；只有本文 18 条的期望值与通过条件构成判据。
同理，参考成品 \`03_reference/\` 也不是唯一合格答案，它只是其中之一份完整实现，附带的
\`03_reference/alt1/\` 就是一份不共享参考源码、不用 ECharts 的等价实现，同样逐条过这 18 条。

**判定结果只有「是」与「否」**，不设「基本达标」「部分通过」。任一条判否即整题不达标；
触发 \`docs/BLOCKING_CRITERIA.md\` 六条一票否决项任意一条，同样整题不达标，不做部分给分。

## 口径与边界

- ${summary}
- 判定依赖的数据是 \`02_input/data/\` 的五份 CSV（生成脚本 \`02_input/scripts/gen_data.py\`，种子 ${source.dataset_seed}，数据自产、无真实个人信息）。
- 定量条目（Q1、Q2、Q3）比的是随包基线 \`03_reference/kpi_baseline.json\`，基线由 \`03_reference/tools/compute_kpi.ts\`
  从 CSV 复算生成，不是手写常量；改数据就必须重算基线，改不回则断言失败。
- 定量比对统一取相对误差，阈值 0.5%（\`|实现值 − 基线值| / max(|基线值|, 1e-9) ≤ 0.005\`），浮点先各自保留一位再比。
- 性能条目 Q4 的测量口径：在本机已 \`npm run build\` 好的 \`npm run preview\` 下测，冷启动一次，从导航开始计时到
  \`body[data-ready="1"]\`；筛选到重绘同理，只算聚合与重绘，不算网络。
- 目检两条（V2 字阶与主色、V4 768 宽度排布）按 \`02_input/design/\` 的三张参考稿判定，色值与字号的精确数值写在
  \`01_requirement/验收口径.md\` 的目检项里，量测方法（取计算样式、量 \`scrollWidth\` 与 \`innerWidth\`）也写在同一处。

## 视觉（${byDim['视觉'].length} 条）

${itemTable(byDim['视觉'])}

## 功能（${byDim['功能'].length} 条）

${itemTable(byDim['功能'])}

## 定量（${byDim['定量'].length} 条）

${itemTable(byDim['定量'])}

## 逐条五字段与落点

${items.map(itemBlock).join('\n')}
## 复跑方式

在题包根目录执行 \`bash run.sh\`（等价于依次跑 基线比对 → 构建 → 16 条自动化用例 → rubric 字段校验），
全绿时末行打印 \`RESULT: PASS\`。单独跑某一条：\`cd 03_reference && npx playwright test -g "F4"\`。
照本文 18 条逐条目检时，用 \`docs/REQUIREMENT_MAP.md\` 反查每一条的实现落点与校验命令。
`;

const targets = [
  [path.join(HERE, 'rubric.json'), `${JSON.stringify(rubricJson, null, 2)}\n`],
  [path.join(HERE, 'rubric.md'), rubricMd],
  [path.join(ROOT, 'docs', 'RUBRIC.md'), rubricDoc],
];

const checkOnly = process.argv.includes('--check');
let drift = 0;
for (const [file, content] of targets) {
  const rel = path.relative(ROOT, file);
  const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (checkOnly) {
    if (cur !== content) {
      console.error(`不同源：${rel} 与 rubric.source.json 生成结果不一致，请重跑 node 04_rubric/build_rubric.mjs`);
      drift += 1;
    } else {
      console.log(`同源：${rel}`);
    }
  } else {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    console.log(`写出：${rel}（${Buffer.byteLength(content)} 字节）`);
  }
}
if (checkOnly && drift > 0) process.exit(1);
