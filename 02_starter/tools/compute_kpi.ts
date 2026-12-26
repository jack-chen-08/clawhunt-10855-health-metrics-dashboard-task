// 从 02_input/data 的 CSV 直接复算基线并写盘，或 --check 与现有 kpi_baseline.json 逐键比对。
// 脚本里没有任何手写常量：所有数字都从 CSV 现算，改数据就必须重算。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assembleDataset, RawBundle } from '../src/data/clean.ts';
import { applyFilters, resolveWindow } from '../src/agg/filter.ts';
import { computeKpis, indexRules } from '../src/agg/kpi.ts';
import { top8 } from '../src/agg/category.ts';
import { dailyCounts, heatMatrix } from '../src/agg/trend.ts';
import { overdueSummary } from '../src/agg/review.ts';
import { FilterState } from '../src/data/types.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, '..');
const dataDir = path.resolve(pkgRoot, '../02_input/data');
const baselinePath = path.resolve(pkgRoot, 'kpi_baseline.json');

const FILES = ['checks.csv', 'staff.csv', 'check_events.csv', 'review_rules.csv', 'sites.csv'] as const;

export function loadRaw(): RawBundle {
  const bundle: Record<string, string> = {};
  for (const f of FILES) bundle[f] = fs.readFileSync(path.join(dataDir, f), 'utf8');
  return bundle as unknown as RawBundle;
}

/** 生成端事实与清洗计数的逐项交叉核对（对不上说明清洗口径写错，不是数据错） */
export function crossCheckFacts(stats: Record<string, number>, facts: any, rules: number): string[] {
  const map: Array<[string, number]> = [
    ['duplicate_rows', stats.duplicate_rows],
    ['archived_without_first_review', stats.archived_without_first_review],
    ['intervened_before_created', stats.intervened_before_created],
    ['cross_midnight', stats.cross_midnight],
    ['created_at_stored_utc', stats.created_at_stored_utc],
    ['adherence_zero_placeholder', stats.adherence_zero_placeholder],
    ['metric_l2_not_in_dictionary', stats.metric_l2_not_in_dictionary],
    ['reflag_event_only', stats.reflag_event_only],
    ['cohort_duplicate_groups', stats.cohort_duplicate_groups],
    ['inactive_staff_referenced', stats.inactive_staff_referenced],
  ];
  const errors: string[] = [];
  for (const [key, got] of map) {
    const want = facts?.dirty?.[key];
    if (want !== got) errors.push(`dirty.${key}: 生成端 ${want} ≠ 清洗端 ${got}`);
  }
  if (facts?.rules_active !== rules) errors.push(`rules_active: ${facts?.rules_active} ≠ ${rules}`);
  if (facts?.rules_obsolete !== stats.rules_obsolete_dropped) {
    errors.push(`rules_obsolete: ${facts?.rules_obsolete} ≠ ${stats.rules_obsolete_dropped}`);
  }
  if (facts?.rows?.checks !== stats.rows_raw) errors.push(`rows.checks: ${facts?.rows?.checks} ≠ ${stats.rows_raw}`);
  return errors;
}

export function computeBaseline() {
  const ds = assembleDataset(loadRaw());
  const facts = JSON.parse(fs.readFileSync(path.join(dataDir, '_generation_facts.json'), 'utf8')) as any;
  const factsErrors = crossCheckFacts(ds.stats as unknown as Record<string, number>, facts, ds.rules.length);
  if (factsErrors.length) {
    console.error('生成端事实与清洗计数不一致：');
    for (const e of factsErrors) console.error('  ' + e);
    process.exit(1);
  }

  const filters: FilterState = {
    range: '30d',
    from: null,
    to: null,
    channel: '全部',
    category: '全部',
    severity: '全部',
  };
  const window = resolveWindow(filters, ds.dataStart, ds.dataEnd);
  const checks = applyFilters(ds.checks, window, filters);
  const rules = indexRules(ds.rules);
  const k = computeKpis(checks, rules);
  const rt = (v: number | null) => (v === null ? null : Math.round(v * 10_000) / 10_000);

  return {
    window: { from: window.from, to: window.to, range: filters.range },
    kpis: {
      total: k.total,
      first_review_pass_rate: rt(k.first_review_pass_rate),
      intervene_pass_rate: rt(k.intervene_pass_rate),
      reflag_rate: rt(k.reflag_rate),
      adherence_avg: rt(k.adherence_avg),
      reviewed: k.reviewed,
      unreviewed: k.unreviewed,
      intervened: k.intervened,
      adherence_n: k.adherence_n,
      archived: k.archived,
      reflagged: k.reflagged,
    },
    top8: top8(checks),
    overdue: (() => {
      const s = overdueSummary(checks, rules);
      return { overdue: s.overdue, total: s.total, ratio: rt(s.ratio) };
    })(),
    trend: dailyCounts(checks, window),
    heat: heatMatrix(checks),
    clean: {
      rows_raw: ds.stats.rows_raw,
      rows_unique: ds.stats.rows_unique,
      duplicate_rows: ds.stats.duplicate_rows,
      intervened_before_created: ds.stats.intervened_before_created,
      archived_without_first_review: ds.stats.archived_without_first_review,
      cross_midnight: ds.stats.cross_midnight,
      created_at_stored_utc: ds.stats.created_at_stored_utc,
      adherence_zero_placeholder: ds.stats.adherence_zero_placeholder,
      metric_l2_not_in_dictionary: ds.stats.metric_l2_not_in_dictionary,
      reflag_event_only: ds.stats.reflag_event_only,
      reflag_from_events: ds.stats.reflag_from_events,
      rules_obsolete_dropped: ds.stats.rules_obsolete_dropped,
      cohort_duplicate_groups: ds.stats.cohort_duplicate_groups,
      inactive_staff_referenced: ds.stats.inactive_staff_referenced,
    },
  };
}

const argv = process.argv.slice(2);
const checkMode = argv.includes('--check');

const baseline = computeBaseline();

if (checkMode) {
  if (!fs.existsSync(baselinePath)) {
    console.error('FAIL baseline-missing: 找不到 kpi_baseline.json，先跑 npm run kpi 生成');
    process.exit(1);
  }
  const existing = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  const keys = ['window', 'kpis', 'top8', 'overdue', 'trend', 'heat', 'clean'];
  const diffs: string[] = [];
  for (const key of keys) {
    const a = JSON.stringify(existing[key]);
    const b = JSON.stringify((baseline as any)[key]);
    if (a !== b) diffs.push(`${key}: 现有 ${a} ≠ 复算 ${b}`);
  }
  if (diffs.length) {
    console.error('FAIL baseline-mismatch: kpi_baseline.json 与 CSV 复算不一致');
    for (const d of diffs) console.error('  ' + d.slice(0, 400));
    process.exit(1);
  }
  console.log('baseline:check OK — 七组键与 CSV 复算逐键一致');
  console.log(`kpis.total=${baseline.kpis.total} first_review_pass_rate=${baseline.kpis.first_review_pass_rate}`);
} else {
  fs.writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + '\n', 'utf8');
  console.log(`wrote ${path.relative(pkgRoot, baselinePath)}`);
  console.log(JSON.stringify(baseline.kpis));
  console.log('top8:', baseline.top8.map((t) => `${t.name}=${t.count}`).join(' '));
  console.log('overdue:', JSON.stringify(baseline.overdue));
}
