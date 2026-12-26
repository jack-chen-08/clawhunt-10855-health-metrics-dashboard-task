// 筛选：把 FilterState 收成一个时间窗口 + 三条等值条件，所有聚合函数共用同一个入口，
// 从结构上不存在「某一处用了旧筛选」的可能。

import { Check, FilterState, RangeWindow, ALL } from '../data/types.ts';
import { parseWall } from '../data/clean.ts';

const DAY_MS = 86_400_000;

function shiftDay(day: string, delta: number): string {
  const ms = parseWall(`${day} 00:00:00`) + delta * DAY_MS;
  return new Date(ms).toISOString().slice(0, 10);
}

function daySpan(from: string, to: string): number {
  return Math.round((parseWall(`${to} 00:00:00`) - parseWall(`${from} 00:00:00`)) / DAY_MS);
}

/** 时间范围三选一 → 具体起止日；非法区间返回 valid=false 与可读提示，不画空图 */
export function resolveWindow(
  f: FilterState,
  dataStart: string,
  dataEnd: string,
): RangeWindow {
  if (f.range === '7d') return { from: shiftDay(dataEnd, -6), to: dataEnd, valid: true, message: null };
  if (f.range === '30d') return { from: shiftDay(dataEnd, -29), to: dataEnd, valid: true, message: null };

  const from = f.from ?? '';
  const to = f.to ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    return { from, to, valid: false, message: '请填写完整的起止日期（格式 YYYY-MM-DD）' };
  }
  if (from > to) {
    return { from, to, valid: false, message: '起始日期晚于结束日期，区间不可用' };
  }
  if (from < dataStart) {
    return { from, to, valid: false, message: `起始日期早于数据起始日 ${dataStart}，该区间不可用` };
  }
  if (to > dataEnd) {
    return { from, to, valid: false, message: `结束日期晚于数据最后一日 ${dataEnd}，该区间不可用` };
  }
  const span = daySpan(from, to) + 1;
  const maxSpan = daySpan(dataStart, dataEnd) + 1;
  if (span > maxSpan) {
    return { from, to, valid: false, message: `区间跨度 ${span} 日超过最长 ${maxSpan} 日，区间不可用` };
  }
  return { from, to, valid: true, message: null };
}

/** 四组筛选逐条落到个案上：时间（按本地日期，含首尾）、渠道、指标大类、异常等级 */
export function applyFilters(checks: Check[], window: RangeWindow, f: FilterState): Check[] {
  if (!window.valid) return [];
  return checks.filter((c) => {
    const day = c.created_at.slice(0, 10);
    if (day < window.from || day > window.to) return false;
    if (f.channel !== ALL && c.channel !== f.channel) return false;
    if (f.category !== ALL && c.metric_l1 !== f.category) return false;
    if (f.severity !== ALL && c.severity !== f.severity) return false;
    return true;
  });
}

export function daysInWindow(window: RangeWindow): string[] {
  const out: string[] = [];
  if (!window.valid) return out;
  let cur = window.from;
  while (cur <= window.to) {
    out.push(cur);
    cur = shiftDay(cur, 1);
  }
  return out;
}

export function defaultFilters(dataEnd: string): FilterState {
  return { range: '30d', from: null, to: null, channel: ALL, category: ALL, severity: ALL };
}
