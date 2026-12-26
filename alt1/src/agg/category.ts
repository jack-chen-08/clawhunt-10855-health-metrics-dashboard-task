// 指标大类分布与 Top 8（等价实现）：桶计数 + 装饰-排序-还原（Schwartzian）两步走。

import { CheckRow } from '../data/types.ts';

export interface CategoryCount {
  name: string;
  count: number;
}

interface Decorated {
  name: string;
  count: number;
  tie: string;
}

function rank(rows: Decorated[]): CategoryCount[] {
  const sorted = rows.sort((a, b) => {
    const d = b.count - a.count;
    if (d !== 0) return d;
    return a.tie < b.tie ? -1 : a.tie > b.tie ? 1 : 0;
  });
  return sorted.map(({ name, count }) => ({ name, count }));
}

export function categoryDistribution(checks: CheckRow[]): CategoryCount[] {
  const buckets = new Map<string, number>();
  for (const c of checks) {
    const prev = buckets.get(c.metric_l1);
    buckets.set(c.metric_l1, prev === undefined ? 1 : prev + 1);
  }
  const decorated: Decorated[] = [];
  buckets.forEach((count, name) => decorated.push({ name, count, tie: name }));
  return rank(decorated);
}

export function top8(checks: CheckRow[]): CategoryCount[] {
  return categoryDistribution(checks).slice(0, 8);
}

export function l2Distribution(checks: CheckRow[]): CategoryCount[] {
  const buckets = new Map<string, number>();
  for (const c of checks) {
    const prev = buckets.get(c.metric_l2);
    buckets.set(c.metric_l2, prev === undefined ? 1 : prev + 1);
  }
  const decorated: Decorated[] = [];
  buckets.forEach((count, name) => decorated.push({ name, count, tie: name }));
  return rank(decorated);
}
