// 18 条 rubric 的字段与同源校验（AC3 的核法）：三个维度都有条目、每条五字段齐全、判定方法非空、
// 三份产出文件同源、自动化条目的断言落点真实存在、与 docs/REQUIREMENT_MAP.md 双向覆盖。
// 用法：cd 03_reference && ./node_modules/.bin/tsx tools/check_rubric.ts
// 全过退出码 0 并打印各维度条数；任一不过打印首个失败项并非零退出。

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, '..');
const packRoot = path.resolve(pkgRoot, '..');
const rubricPath = path.join(packRoot, '04_rubric', 'rubric.json');
const rubricMd = path.join(packRoot, '04_rubric', 'rubric.md');
const rubricDoc = path.join(packRoot, 'docs', 'RUBRIC.md');
const mapPath = path.join(packRoot, 'docs', 'REQUIREMENT_MAP.md');

const fails: string[] = [];
const bad = (m: string) => fails.push(m);

const DIMS = ['视觉', '功能', '定量'] as const;
const EXPECT_COUNTS: Record<string, number> = { 视觉: 6, 功能: 8, 定量: 4 };
const EXPECT_IDS = [
  ...Array.from({ length: 6 }, (_, i) => `V${i + 1}`),
  ...Array.from({ length: 8 }, (_, i) => `F${i + 1}`),
  ...Array.from({ length: 4 }, (_, i) => `Q${i + 1}`),
];
const REQUIRED = ['id', 'dimension', 'title', 'method', 'expected', 'pass'] as const;

if (!fs.existsSync(rubricPath)) {
  console.error('缺少 04_rubric/rubric.json：先跑 node 04_rubric/build_rubric.mjs');
  process.exit(1);
}
const rubric = JSON.parse(fs.readFileSync(rubricPath, 'utf8')) as any;
const items: any[] = rubric.items ?? [];

// ① 条数与三维度
if (items.length !== 18) bad(`条目总数应为 18，实为 ${items.length}`);
if (rubric.total !== 18) bad(`rubric.total 应为 18，实为 ${rubric.total}`);
for (const d of DIMS) {
  const n = items.filter((i) => i.dimension === d).length;
  if (n !== EXPECT_COUNTS[d]) bad(`维度「${d}」应有 ${EXPECT_COUNTS[d]} 条，实为 ${n}`);
  if (rubric.counts?.[d] !== n) bad(`rubric.counts.${d}=${rubric.counts?.[d]} 与条目实计数 ${n} 不符`);
}

// ② 编号齐全且唯一
const ids = items.map((i) => i.id);
for (const want of EXPECT_IDS) if (!ids.includes(want)) bad(`缺条目编号 ${want}`);
for (const id of ids) if (!EXPECT_IDS.includes(id)) bad(`出现未知编号 ${id}`);
if (new Set(ids).size !== ids.length) bad('编号有重复');

// ③ 五字段齐全且非空，判定方法非空（AC3 原话）
for (const it of items) {
  for (const f of REQUIRED) {
    const v = it[f];
    if (typeof v !== 'string' || v.trim() === '') bad(`${it?.id ?? '?'} 的字段「${f}」为空`);
  }
  if (typeof it.pass !== 'string' || !/(通过|判否|命中)/.test(it.pass)) {
    bad(`${it.id} 的通过条件没有可判定的通过与判否表述`);
  }
  if (!['自动', '目检'].includes(it.mode)) bad(`${it.id} 的判定方式应为 自动/目检，实为 ${it.mode}`);
  if (!Array.isArray(it.requirements) || it.requirements.length === 0) bad(`${it.id} 未反查需求编号`);
  if (typeof it.assertion !== 'string' || it.assertion.trim() === '') bad(`${it.id} 缺断言落点`);
}

// ④ 判定方式配比：16 自动 + 2 目检
const auto = items.filter((i) => i.mode === '自动').length;
const visual = items.filter((i) => i.mode === '目检').length;
if (auto !== 16) bad(`可自动化条目应为 16 条，实为 ${auto}`);
if (visual !== 2) bad(`目检条目应为 2 条，实为 ${visual}`);
if (rubric.modes?.['自动'] !== auto || rubric.modes?.['目检'] !== visual) bad('rubric.modes 与条目实计数不符');

// ⑤ 自动化条目的断言落点必须真实存在，且对应 spec 文件里能找回该编号的 test
for (const it of items.filter((i) => i.mode === '自动')) {
  const m = /^(.*\.ts)#(V\d+|F\d+|Q\d+)$/.exec(it.assertion);
  if (!m) {
    bad(`${it.id} 的断言落点格式应为「相对路径#编号」，实为 ${it.assertion}`);
    continue;
  }
  const spec = path.join(packRoot, m[1]);
  if (!fs.existsSync(spec)) {
    bad(`${it.id} 的断言文件不存在：${m[1]}`);
    continue;
  }
  const src = fs.readFileSync(spec, 'utf8');
  if (!src.includes(`test('${m[2]} `) && !src.includes(`test("${m[2]} `)) {
    bad(`${it.id} 在 ${m[1]} 里找不到编号为 ${m[2]} 的用例`);
  }
}

// ⑥ 三份产出同源（重跑生成器 --check，只比不写）
try {
  execFileSync(process.execPath, [path.join(packRoot, '04_rubric', 'build_rubric.mjs'), '--check'], { stdio: 'pipe' });
} catch (e: any) {
  bad(`三份产出不同源：${String(e.stdout ?? e.message).trim().split('\n')[0]}`);
}

// ⑦ 两份 md 都写明了「等价实现同样必须通过」，且都含 18 个编号
for (const f of [rubricMd, rubricDoc]) {
  if (!fs.existsSync(f)) {
    bad(`缺文档 ${path.relative(packRoot, f)}`);
    continue;
  }
  const md = fs.readFileSync(f, 'utf8');
  for (const id of EXPECT_IDS) if (!md.includes(`| ${id} |`)) bad(`${path.relative(packRoot, f)} 缺条目行 ${id}`);
  if (f === rubricDoc && !md.includes('等价实现同样必须通过')) {
    bad('docs/RUBRIC.md 开头缺「等价实现同样必须通过」判定原则');
  }
}
const docText = fs.existsSync(rubricDoc) ? fs.readFileSync(rubricDoc, 'utf8') : '';
const principleAt = docText.indexOf('等价实现同样必须通过');
if (principleAt >= 0 && principleAt > 1200) bad('docs/RUBRIC.md 的「等价实现同样必须通过」没有写在开头');

// ⑧ 与需求落点表双向覆盖
let reqCovered = false;
if (!fs.existsSync(mapPath)) {
  console.log('[跳过] docs/REQUIREMENT_MAP.md 尚未生成，双向覆盖本趟不校验（生成后自动生效）');
} else {
  reqCovered = true;
  const map = fs.readFileSync(mapPath, 'utf8');
  const reqIds = [...new Set(map.match(/^\|\s*(R\d+)\s*\|/gm)?.map((s) => s.replace(/[|\s]/g, '')) ?? [])];
  if (reqIds.length !== 17) bad(`docs/REQUIREMENT_MAP.md 应有 17 行需求（R1–R17），实为 ${reqIds.length}`);
  const usedBy = new Map<string, string[]>();
  for (const it of items) {
    for (const r of it.requirements ?? []) {
      if (!reqIds.includes(r)) bad(`${it.id} 反查的需求 ${r} 不在 REQUIREMENT_MAP.md 的 17 行里`);
      usedBy.set(r, [...(usedBy.get(r) ?? []), it.id]);
    }
  }
  for (const r of reqIds) {
    if (!usedBy.has(r)) bad(`需求 ${r} 在 rubric 里没有落点（出现落单需求）`);
    // 落点表每一行都要写出断言编号，与 rubric 的编号对得上
    const row = map.split('\n').find((l) => l.startsWith(`| ${r} `)) ?? '';
    const cited = usedBy.get(r) ?? [];
    if (cited.length > 0 && !cited.some((id) => new RegExp(`\\b${id}\\b|${id}`).test(row))) {
      bad(`需求 ${r} 的落点行没写出 rubric 编号（rubric 侧为 ${cited.join('、')}）`);
    }
  }
}

// ---------- 输出 ----------
if (fails.length > 0) {
  console.error(`rubric 校验失败 ${fails.length} 项：`);
  fails.slice(0, 12).forEach((f) => console.error('  - ' + f));
  console.error('RUBRIC: FAIL');
  process.exit(1);
}
console.log('rubric 字段校验通过：五字段齐全、判定方法非空、三份产出同源');
console.log(`视觉 ${rubric.counts['视觉']} 条 ／ 功能 ${rubric.counts['功能']} 条 ／ 定量 ${rubric.counts['定量']} 条 ＝ 共 ${items.length} 条`);
console.log(`判定方式：自动 ${auto} 条 ／ 目检 ${visual} 条`);
console.log(`需求双向覆盖：${reqCovered ? '17 行需求全部有 rubric 落点，rubric 18 条全部反查回需求行' : '本趟跳过'}`);
console.log('RUBRIC: PASS');
