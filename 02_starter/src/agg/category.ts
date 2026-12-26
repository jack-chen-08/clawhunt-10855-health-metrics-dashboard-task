// 指标大类分布与 Top 8：条数降序、并列按分类名升序（升序用 localeCompare 的码点序，保证跨机一致）。

import { Check } from '../data/types.ts';

export interface CategoryCount {
  name: string;
  count: number;
}

export function compareName(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** 全量分布：条数降序，并列按分类名升序 */
export function categoryDistribution(checks: Check[]): CategoryCount[] {
  const counter = new Map<string, number>();
  for (const c of checks) counter.set(c.metric_l1, (counter.get(c.metric_l1) ?? 0) + 1);
  return [...counter.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => (b.count - a.count) || compareName(a.name, b.name));
}

/** Top 8：只在已筛过的集合内排序 */
export function top8(checks: Check[]): CategoryCount[] {
  return categoryDistribution(checks).slice(0, 8);
}

/** 细分指标分布（含错字归入的「其他」桶） */
export function l2Distribution(checks: Check[]): CategoryCount[] {
  const counter = new Map<string, number>();
  for (const c of checks) counter.set(c.metric_l2, (counter.get(c.metric_l2) ?? 0) + 1);
  return [...counter.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => (b.count - a.count) || compareName(a.name, b.name));
}
