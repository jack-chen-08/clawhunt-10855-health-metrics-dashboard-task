// 04_verifier/compare_alt1.ts — 参考成品与等价实现 alt1 的 24 项逐项比对
//
// 用法：cd 03_reference && ./node_modules/.bin/tsx ../04_verifier/compare_alt1.ts
// 产物：evidence/alt1_vs_ref.json（24 项：12 个指标字段 + 3 个超时合计字段 + Top 8 的 8 个计数 + 按日合计 1 项）
// 判据：计数类必须相等；比率/均分类相对误差 ≤ 0.5%（与 rubric 的定量条款同一口径）。

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(here, '..');
const DATA = resolve(ROOT, '02_input/data');
const FILES = ['checks.csv', 'staff.csv', 'check_events.csv', 'review_rules.csv', 'sites.csv'];
const raw: Record<string, string> = {};
for (const f of FILES) raw[f] = readFileSync(`${DATA}/${f}`, 'utf8');

const F0 = { range: '30d', from: null, to: null, channel: '全部', category: '全部', severity: '全部' };

async function run(dir: string) {
  const base = resolve(ROOT, dir, 'src');
  const clean: any = await import(`${base}/data/clean.ts`);
  const kpi: any = await import(`${base}/agg/kpi.ts`);
  const filt: any = await import(`${base}/agg/filter.ts`);
  const cat: any = await import(`${base}/agg/category.ts`);
  const rev: any = await import(`${base}/agg/review.ts`);
  const tr: any = await import(`${base}/agg/trend.ts`);
  const ds: any = clean.assembleDataset(raw);
  const rules: Map<string, any> = kpi.indexRules(ds.rules);
  const win: any = filt.resolveWindow(F0, ds.dataStart, ds.dataEnd);
  const checks: any[] = filt.applyFilters(ds.checks, win, F0);
  return {
    k: kpi.computeKpis(checks, rules),
    o: rev.overdueSummary(checks, rules),
    top: cat.top8(checks),
    trend: tr.dailyCounts(checks, win),
    heat: tr.heatMatrix(checks),
    n: checks.length,
  };
}

const ref = await run('03_reference');
const alt = await run('alt1');

const items: any[] = [];
const push = (key: string, a: any, b: any, kind: 'count' | 'number' | 'ratio') => {
  const same = a === b;
  const diffAbs = typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) : null;
  const diffPct =
    typeof a === 'number' && typeof b === 'number' && b !== 0 ? (Math.abs(a - b) / Math.abs(b)) * 100 : b === a ? 0 : null;
  const pass = kind === 'ratio' || kind === 'number' ? (diffPct ?? 999) <= 0.5 : same;
  items.push({ key, ref: a, alt1: b, diff_abs: diffAbs, diff_pct: diffPct, kind, pass });
};

const kpiKeys: Array<[string, string]> = [
  ['kpis.total', 'count'],
  ['kpis.reviewed', 'count'],
  ['kpis.unreviewed', 'count'],
  ['kpis.first_review_pass_rate', 'ratio'],
  ['kpis.intervened', 'count'],
  ['kpis.not_intervened', 'count'],
  ['kpis.intervene_pass_rate', 'ratio'],
  ['kpis.adherence_n', 'count'],
  ['kpis.adherence_avg', 'number'],
  ['kpis.archived', 'count'],
  ['kpis.reflagged', 'count'],
  ['kpis.reflag_rate', 'ratio'],
];
for (const [path, kind] of kpiKeys) {
  const name = path.split('.')[1];
  push(path, ref.k[name], alt.k[name], kind as any);
}
push('overdue.overdue', ref.o.overdue, alt.o.overdue, 'count');
push('overdue.total', ref.o.total, alt.o.total, 'count');
push('overdue.ratio', ref.o.ratio, alt.o.ratio, 'ratio');
for (let i = 0; i < 8; i += 1) {
  push(`top8[${i}].count`, ref.top[i].count, alt.top[i].count, 'count');
}
const refSum = ref.trend.reduce((s: number, d: any) => s + d.count, 0);
const altSum = alt.trend.reduce((s: number, d: any) => s + d.count, 0);
push('trend.total', refSum, altSum, 'count');

const side = {
  top8_names_identical: ref.top.map((c: any) => c.name).join('|') === alt.top.map((c: any) => c.name).join('|'),
  trend_days_identical:
    ref.trend.map((d: any) => d.day).join('|') === alt.trend.map((d: any) => d.day).join('|') &&
    ref.trend.map((d: any) => d.count).join('|') === alt.trend.map((d: any) => d.count).join('|'),
  heat_matrix_identical: JSON.stringify(ref.heat) === JSON.stringify(alt.heat),
  row_counts: { ref: ref.n, alt1: alt.n },
};

const failed = items.filter((it) => !it.pass);
const payload = {
  generated_by: '04_verifier/compare_alt1.ts',
  method: '参考成品与等价实现各跑一遍全链路（清洗→筛选→聚合），逐项比 24 个数；计数必须相等，比率/均分相对误差 ≤0.5%',
  tolerance_pct: 0.5,
  items_total: items.length,
  items_passed: items.length - failed.length,
  failed_keys: failed.map((f) => f.key),
  side_checks: side,
  items,
};
mkdirSync(resolve(ROOT, 'evidence'), { recursive: true });
writeFileSync(resolve(ROOT, 'evidence/alt1_vs_ref.json'), JSON.stringify(payload, null, 2) + '\n', 'utf8');
console.log(
  `alt1_vs_ref items=${items.length} passed=${payload.items_passed} failed=${failed.length} ` +
    `names=${side.top8_names_identical} trend=${side.trend_days_identical} heat=${side.heat_matrix_identical}`,
);
process.exit(failed.length === 0 && side.top8_names_identical && side.trend_days_identical && side.heat_matrix_identical ? 0 : 1);
