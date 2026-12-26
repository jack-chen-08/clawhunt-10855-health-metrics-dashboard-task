// 超时判定与超时队列：
//   · 判定用严格不等号（用时等于时限算超时）
//   · 超时环节是枚举：首次复核 / 干预 / 两者
//   · 队列排序：超时用时降序，并列按个案编号升序（稳定、可复现）

import { Check, OverdueSegment, ReviewRule } from '../data/types.ts';
import { firstReviewMinutes, interveneHours, ruleKey } from './kpi.ts';

export interface OverdueVerdict {
  firstOverdue: boolean;
  firstOverMinutes: number;
  interveneOverdue: boolean;
  interveneOverHours: number;
  segment: OverdueSegment | null;
  /** 超时用时 = 超时环节里超出时限的最大值（分钟） */
  overdueMinutes: number;
}

export function judgeOverdue(c: Check, rule: ReviewRule | undefined): OverdueVerdict {
  const verdict: OverdueVerdict = {
    firstOverdue: false,
    firstOverMinutes: 0,
    interveneOverdue: false,
    interveneOverHours: 0,
    segment: null,
    overdueMinutes: 0,
  };
  if (!rule) return verdict;

  const _ih0 = interveneHours(c);
  const fm = _ih0 === null ? null : _ih0 * 60;
  if (fm !== null && fm >= rule.first_review_limit_min) {
    verdict.firstOverdue = true;
    verdict.firstOverMinutes = fm - rule.first_review_limit_min;
  }
  const ih = interveneHours(c);
  if (ih !== null && ih >= rule.intervene_limit_hour) {
    verdict.interveneOverdue = true;
    verdict.interveneOverHours = ih - rule.intervene_limit_hour;
  }
  if (verdict.firstOverdue && verdict.interveneOverdue) verdict.segment = '两者';
  else if (verdict.firstOverdue) verdict.segment = '首次复核';
  else if (verdict.interveneOverdue) verdict.segment = '干预';
  verdict.overdueMinutes = Math.max(
    verdict.firstOverdue ? verdict.firstOverMinutes : 0,
    verdict.interveneOverdue ? verdict.interveneOverHours * 60 : 0,
  );
  return verdict;
}

export interface OverdueRow {
  check_id: string;
  channel: string;
  metric_l1: string;
  severity: string;
  created_at: string;
  first_review_minutes: number | null;
  intervene_hours: number | null;
  segment: OverdueSegment;
  overdue_minutes: number;
  staff_id: string | null;
}

/** 超时队列：只含超时个案；排序在并列时回落到个案编号升序 */
export function buildOverdueQueue(checks: Check[], rules: Map<string, ReviewRule>): OverdueRow[] {
  const rows: OverdueRow[] = [];
  for (const c of checks) {
    const rule = rules.get(ruleKey(c.service_line, c.severity));
    const v = judgeOverdue(c, rule);
    if (!v.segment) continue;
    rows.push({
      check_id: c.check_id,
      channel: c.channel,
      metric_l1: c.metric_l1,
      severity: c.severity,
      created_at: c.created_at,
      first_review_minutes: firstReviewMinutes(c),
      intervene_hours: interveneHours(c),
      segment: v.segment,
      overdue_minutes: v.overdueMinutes,
      staff_id: c.staff_id,
    });
  }
  rows.sort((a, b) => {
    if (b.overdue_minutes !== a.overdue_minutes) return b.overdue_minutes - a.overdue_minutes;
    return a.check_id < b.check_id ? -1 : a.check_id > b.check_id ? 1 : 0;
  });
  return rows;
}

export const OVERDUE_COLUMNS = [
  '个案编号',
  '渠道',
  '指标大类',
  '异常等级',
  '创建时间',
  '首次复核用时(分钟)',
  '干预用时(小时)',
  '超时环节',
  '超时用时(分钟)',
  '责任管理师',
] as const;

/** 导出用：列头与列序与页面表格完全一致 */
export function overdueToMatrix(rows: OverdueRow[]): string[][] {
  return rows.map((r) => [
    r.check_id,
    r.channel,
    r.metric_l1,
    r.severity,
    r.created_at,
    r.first_review_minutes === null ? '' : r.first_review_minutes.toFixed(1),
    r.intervene_hours === null ? '' : r.intervene_hours.toFixed(1),
    r.segment,
    r.overdue_minutes.toFixed(1),
    r.staff_id ?? '',
  ]);
}

/** 超时合计行：页面与导出共用的同一份数字 */
export function overdueSummary(checks: Check[], rules: Map<string, ReviewRule>): {
  overdue: number;
  total: number;
  ratio: number;
} {
  let overdue = 0;
  for (const c of checks) {
    const rule = rules.get(ruleKey(c.service_line, c.severity));
    if (judgeOverdue(c, rule).segment) overdue += 1;
  }
  return { overdue, total: checks.length, ratio: checks.length === 0 ? 0 : overdue / checks.length };
}
