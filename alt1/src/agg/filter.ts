// 筛选层：三档时间 + 自定义区间 → 窗口；四组条件落到个案。窗口不合法时返回空集并带可读提示。

import { ALL, CheckRow, FilterState, RangeWindow } from '../data/types.ts';
import { daysBetween, shiftDayText } from '../data/clock.ts';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function resolveWindow(f: FilterState, dataStart: string, dataEnd: string): RangeWindow {
  if (f.range === '7d') return { from: shiftDayText(dataEnd, -6), to: dataEnd, valid: true, message: null };
  if (f.range === '30d') return { from: shiftDayText(dataEnd, -29), to: dataEnd, valid: true, message: null };

  const from = f.from ?? '';
  const to = f.to ?? '';
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
    return { from, to, valid: false, message: '请填写完整的起止日期（格式 YYYY-MM-DD）' };
  }
  if (from > to) return { from, to, valid: false, message: '起始日期晚于结束日期，区间不可用' };
  if (from < dataStart) return { from, to, valid: false, message: `起始日期早于数据起始日 ${dataStart}，该区间不可用` };
  if (to > dataEnd) return { from, to, valid: false, message: `结束日期晚于数据最后一日 ${dataEnd}，该区间不可用` };
  const span = daysBetween(from, to) + 1;
  const maxSpan = daysBetween(dataStart, dataEnd) + 1;
  if (span > maxSpan) return { from, to, valid: false, message: `区间跨度 ${span} 日超过最长 ${maxSpan} 日，区间不可用` };
  return { from, to, valid: true, message: null };
}

export function applyFilters(rows: CheckRow[], win: RangeWindow, f: FilterState): CheckRow[] {
  if (!win.valid) return [];
  const out: CheckRow[] = [];
  for (const c of rows) {
    const day = c.created_at.slice(0, 10);
    if (day < win.from || day > win.to) continue;
    if (f.channel !== ALL && c.channel !== f.channel) continue;
    if (f.category !== ALL && c.metric_l1 !== f.category) continue;
    if (f.severity !== ALL && c.severity !== f.severity) continue;
    out.push(c);
  }
  return out;
}

export function daysInWindow(win: RangeWindow): string[] {
  const out: string[] = [];
  if (!win.valid) return out;
  const n = daysBetween(win.from, win.to);
  for (let k = 0; k <= n; k += 1) out.push(shiftDayText(win.from, k));
  return out;
}

export function defaultFilters(): FilterState {
  return { range: '30d', from: null, to: null, channel: ALL, category: ALL, severity: ALL };
}
