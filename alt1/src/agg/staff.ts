// 班组达标率、管理师散点与最近 10 条（等价实现）。
// 散点只给「在筛选结果里有个案」的管理师出点；纵轴取依从性均分，无有效评分时为 null。

import { Analyst, CheckRow, ReviewRule } from '../data/types.ts';
import { firstReviewMinutes, isFirstReviewPass, ruleKey } from './kpi.ts';

export interface ShiftRow {
  shift: string;
  cases: number;
  reviewed: number;
  pass_rate: number | null;
}

export const SHIFTS = ['一班', '二班', '三班', '夜班'];

export function shiftPassRates(checks: CheckRow[], staff: Analyst[], rules: Map<string, ReviewRule>): ShiftRow[] {
  const shiftOf = new Map<string, string>();
  for (const s of staff) shiftOf.set(s.staff_id, s.shift);

  const slots = new Map<string, { cases: number; reviewed: number; pass: number }>();
  for (const sh of SHIFTS) slots.set(sh, { cases: 0, reviewed: 0, pass: 0 });

  for (const c of checks) {
    const name = c.staff_id === null ? undefined : shiftOf.get(c.staff_id);
    const slot = name === undefined ? undefined : slots.get(name);
    if (slot === undefined) continue;
    slot.cases += 1;
    const fm = firstReviewMinutes(c);
    if (fm === null) continue;
    slot.reviewed += 1;
    const rule = rules.get(ruleKey(c.service_line, c.severity));
    if (rule !== undefined && isFirstReviewPass(fm, rule.first_review_limit_min)) slot.pass += 1;
  }

  return SHIFTS.map((shift) => {
    const s = slots.get(shift)!;
    return { shift, cases: s.cases, reviewed: s.reviewed, pass_rate: s.reviewed === 0 ? null : s.pass / s.reviewed };
  });
}

export interface StaffPoint {
  staff_id: string;
  shift: string;
  active: boolean;
  cases: number;
  adherence_avg: number | null;
}

export function staffPoints(checks: CheckRow[], staff: Analyst[]): StaffPoint[] {
  const meta = new Map<string, Analyst>();
  for (const s of staff) meta.set(s.staff_id, s);

  const acc = new Map<string, { cases: number; sum: number; n: number }>();
  for (const c of checks) {
    if (c.staff_id === null) continue;
    let slot = acc.get(c.staff_id);
    if (slot === undefined) {
      slot = { cases: 0, sum: 0, n: 0 };
      acc.set(c.staff_id, slot);
    }
    slot.cases += 1;
    if (c.adherence !== null) {
      slot.sum += c.adherence;
      slot.n += 1;
    }
  }

  const ids = Array.from(acc.keys()).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return ids.map((id) => {
    const slot = acc.get(id)!;
    const m = meta.get(id);
    return {
      staff_id: id,
      shift: m === undefined ? '' : m.shift,
      active: m === undefined ? false : m.active,
      cases: slot.cases,
      adherence_avg: slot.n === 0 ? null : slot.sum / slot.n,
    };
  });
}

export interface RecentCase {
  check_id: string;
  metric_l1: string;
  first_review_minutes: number | null;
  adherence: number | null;
  created_at: string;
}

export function recentCasesOf(checks: CheckRow[], staffId: string, limit = 10): RecentCase[] {
  const mine = checks.filter((c) => c.staff_id === staffId);
  mine.sort((a, b) => {
    if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1;
    return a.check_id < b.check_id ? -1 : a.check_id > b.check_id ? 1 : 0;
  });
  return mine.slice(0, limit).map((c) => ({
    check_id: c.check_id,
    metric_l1: c.metric_l1,
    first_review_minutes: firstReviewMinutes(c),
    adherence: c.adherence,
    created_at: c.created_at,
  }));
}
