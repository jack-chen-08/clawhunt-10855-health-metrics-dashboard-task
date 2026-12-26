// 复核班组达标率与健康管理师散点（负载 = 名下个案数，纵轴 = 依从性均分）。

import { Analyst, Check, ReviewRule } from '../data/types.ts';
import { firstReviewMinutes, isFirstReviewPass, ruleKey } from './kpi.ts';

export interface ShiftRow {
  shift: string;
  cases: number;
  reviewed: number;
  pass_rate: number | null;
}

export const SHIFTS = ['一班', '二班', '三班', '夜班'];

export function shiftPassRates(
  checks: Check[],
  staff: Analyst[],
  rules: Map<string, ReviewRule>,
): ShiftRow[] {
  const shiftOf = new Map(staff.map((s) => [s.staff_id, s.shift]));
  const acc = new Map<string, { cases: number; reviewed: number; pass: number }>();
  for (const sh of SHIFTS) acc.set(sh, { cases: 0, reviewed: 0, pass: 0 });
  for (const c of checks) {
    const sh = c.staff_id ? shiftOf.get(c.staff_id) : undefined;
    if (!sh || !acc.has(sh)) continue;
    const slot = acc.get(sh)!;
    slot.cases += 1;
    const fm = firstReviewMinutes(c);
    if (fm === null) continue;
    slot.reviewed += 1;
    const rule = rules.get(ruleKey(c.service_line, c.severity));
    if (rule && isFirstReviewPass(fm, rule.first_review_limit_min)) slot.pass += 1;
  }
  return SHIFTS.map((shift) => {
    const s = acc.get(shift)!;
    return {
      shift,
      cases: s.cases,
      reviewed: s.reviewed,
      pass_rate: s.reviewed === 0 ? null : s.pass / s.reviewed,
    };
  });
}

export interface StaffPoint {
  staff_id: string;
  shift: string;
  active: boolean;
  cases: number;
  adherence_avg: number | null;
}

/** 负载依从性分点位：每个在筛选结果里有个案的管理师一个点 */
export function staffPoints(checks: Check[], staff: Analyst[]): StaffPoint[] {
  const byId = new Map(staff.map((s) => [s.staff_id, s]));
  const acc = new Map<string, { cases: number; sum: number; n: number }>();
  for (const c of checks) {
    if (!c.staff_id) continue;
    const slot = acc.get(c.staff_id) ?? { cases: 0, sum: 0, n: 0 };
    slot.cases += 1;
    if (c.adherence !== null) {
      slot.sum += c.adherence;
      slot.n += 1;
    }
    acc.set(c.staff_id, slot);
  }
  return [...acc.entries()]
    .map(([id, s]) => {
      const meta = byId.get(id);
      return {
        staff_id: id,
        shift: meta?.shift ?? '',
        active: meta?.active ?? false,
        cases: s.cases,
        adherence_avg: s.n === 0 ? null : s.sum / s.n,
      };
    })
    .sort((a, b) => (a.staff_id < b.staff_id ? -1 : a.staff_id > b.staff_id ? 1 : 0));
}

export interface RecentCase {
  check_id: string;
  metric_l1: string;
  first_review_minutes: number | null;
  adherence: number | null;
  created_at: string;
}

/** 某个管理师最近 10 条个案：创建时间降序，同刻按个案编号升序 */
export function recentCasesOf(checks: Check[], staffId: string, limit = 10): RecentCase[] {
  return checks
    .filter((c) => c.staff_id === staffId)
    .sort((a, b) => {
      if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1;
      return a.check_id < b.check_id ? -1 : a.check_id > b.check_id ? 1 : 0;
    })
    .slice(0, limit)
    .map((c) => ({
      check_id: c.check_id,
      metric_l1: c.metric_l1,
      first_review_minutes: firstReviewMinutes(c),
      adherence: c.adherence,
      created_at: c.created_at,
    }));
}
