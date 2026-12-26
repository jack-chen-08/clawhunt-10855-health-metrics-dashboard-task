// 按日条数数组与 24×7 热力矩阵（等价实现）：星期用整数日历算，不经过 Date。

import { CheckRow, RangeWindow } from '../data/types.ts';
import { daysInWindow } from './filter.ts';
import { weekdayIndex } from '../data/clock.ts';

export interface DayPoint {
  day: string;
  count: number;
}

export function weekdayOf(day: string): number {
  return weekdayIndex(day);
}

export function hourOf(timestamp: string): number {
  return Number(timestamp.slice(11, 13));
}

export function dailyCounts(checks: CheckRow[], win: RangeWindow): DayPoint[] {
  const days = daysInWindow(win);
  const tally = new Map<string, number>();
  for (const c of checks) {
    const d = c.created_at.slice(0, 10);
    const prev = tally.get(d);
    tally.set(d, prev === undefined ? 1 : prev + 1);
  }
  return days.map((day) => ({ day, count: tally.get(day) ?? 0 }));
}

export function heatMatrix(checks: CheckRow[]): number[][] {
  const grid: number[][] = [];
  for (let w = 0; w < 7; w += 1) grid.push(new Array<number>(24).fill(0));
  for (const c of checks) {
    grid[weekdayOf(c.created_at.slice(0, 10))][hourOf(c.created_at)] += 1;
  }
  return grid;
}

export const WEEKDAY_LABELS = ['星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日'];

export function heatTotal(matrix: number[][]): number {
  let n = 0;
  for (const row of matrix) for (const v of row) n += v;
  return n;
}

export function heatShare(matrix: number[][], weekday: number, hour: number): number {
  const total = heatTotal(matrix);
  return total === 0 ? 0 : (matrix[weekday][hour] / total) * 100;
}
