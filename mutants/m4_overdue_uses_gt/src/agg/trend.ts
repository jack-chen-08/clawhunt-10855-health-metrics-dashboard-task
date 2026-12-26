// 时间趋势与热力矩阵：按日条数数组（横轴 = 窗口内每一天，零值补齐）与 24×7 热力（纵轴星期一至星期日）。

import { Check } from '../data/types.ts';
import { parseWall } from '../data/clean.ts';
import { daysInWindow } from './filter.ts';
import { RangeWindow } from '../data/types.ts';

export interface DayPoint {
  day: string;
  count: number;
}

/** 星期一 = 0，星期日 = 6（本地日期） */
export function weekdayOf(day: string): number {
  const ms = parseWall(`${day} 00:00:00`);
  return (new Date(ms).getUTCDay() + 6) % 7;
}

export function hourOf(timestamp: string): number {
  return Number(timestamp.slice(11, 13));
}

/** 按日条数数组：窗口内每一天都在，缺的那天补 0（不跳过） */
export function dailyCounts(checks: Check[], window: RangeWindow): DayPoint[] {
  const days = daysInWindow(window);
  const counter = new Map<string, number>();
  for (const c of checks) {
    const day = c.created_at.slice(0, 10);
    counter.set(day, (counter.get(day) ?? 0) + 1);
  }
  return days.map((day) => ({ day, count: counter.get(day) ?? 0 }));
}

/** 24×7 热力矩阵：matrix[星期][小时]，星期 0 = 星期一 */
export function heatMatrix(checks: Check[]): number[][] {
  const m: number[][] = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  for (const c of checks) {
    const day = c.created_at.slice(0, 10);
    const w = weekdayOf(day);
    const h = hourOf(c.created_at);
    m[w][h] += 1;
  }
  return m;
}

export const WEEKDAY_LABELS = ['星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日'];

export function heatTotal(matrix: number[][]): number {
  return matrix.reduce((acc, row) => acc + row.reduce((a, b) => a + b, 0), 0);
}

/** 悬浮提示用：该时段条数与占全量的百分比 */
export function heatShare(matrix: number[][], weekday: number, hour: number): number {
  const total = heatTotal(matrix);
  if (total === 0) return 0;
  return (matrix[weekday][hour] / total) * 100;
}
