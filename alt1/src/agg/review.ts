// 超时判定与超时队列（等价实现）：
//   · 超时 = 用时 >= 时限（等于时限算超时）
//   · 超时环节枚举：首次复核 / 干预 / 两者
//   · 队列排序：超时用时降序，并列时按个案编号升序（并列必须落到确定顺序）

import { CheckRow, ReviewRule, Segment } from '../data/types.ts';
import { firstReviewMinutes, interveneHours, ruleKey } from './kpi.ts';

export interface Verdict {
  firstOverdue: boolean;
  firstOverMinutes: number;
  interveneOverdue: boolean;
  interveneOverHours: number;
  segment: Segment | null;
  overdueMinutes: number;
}

export function judgeOverdue(c: CheckRow, rule: ReviewRule | undefined): Verdict {
  const v: Verdict = {
    firstOverdue: false, firstOverMinutes: 0,
    interveneOverdue: false, interveneOverHours: 0,
    segment: null, overdueMinutes: 0,
  };
  if (rule === undefined) return v;

  const fm = firstReviewMinutes(c);
  if (fm !== null && !(fm < rule.first_review_limit_min)) {
    v.firstOverdue = true;
    v.firstOverMinutes = fm - rule.first_review_limit_min;
  }
  const ih = interveneHours(c);
  if (ih !== null && !(ih < rule.intervene_limit_hour)) {
    v.interveneOverdue = true;
    v.interveneOverHours = ih - rule.intervene_limit_hour;
  }
  v.segment = v.firstOverdue && v.interveneOverdue ? '两者' : v.firstOverdue ? '首次复核' : v.interveneOverdue ? '干预' : null;
  const byReview = v.firstOverdue ? v.firstOverMinutes : 0;
  const byIntervene = v.interveneOverdue ? v.interveneOverHours * 60 : 0;
  v.overdueMinutes = byReview > byIntervene ? byReview : byIntervene;
  return v;
}

export interface QueueRow {
  check_id: string;
  channel: string;
  metric_l1: string;
  severity: string;
  created_at: string;
  first_review_minutes: number | null;
  intervene_hours: number | null;
  segment: Segment;
  overdue_minutes: number;
  staff_id: string | null;
}

export function buildOverdueQueue(checks: CheckRow[], rules: Map<string, ReviewRule>): QueueRow[] {
  const picked: Array<{ row: QueueRow; sortKey: string; weight: number }> = [];
  for (const c of checks) {
    const v = judgeOverdue(c, rules.get(ruleKey(c.service_line, c.severity)));
    if (v.segment === null) continue;
    picked.push({
      row: {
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
      },
      weight: v.overdueMinutes,
      sortKey: c.check_id,
    });
  }
  picked.sort((a, b) => (b.weight - a.weight) || (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0));
  return picked.map((p) => p.row);
}

export const OVERDUE_COLUMNS = [
  '个案编号', '渠道', '指标大类', '异常等级', '创建时间',
  '首次复核用时(分钟)', '干预用时(小时)', '超时环节', '超时用时(分钟)', '责任管理师',
] as const;

const fixed1 = (v: number | null): string => (v === null ? '' : v.toFixed(1));

export function overdueToMatrix(rows: QueueRow[]): string[][] {
  return rows.map((r) => [
    r.check_id, r.channel, r.metric_l1, r.severity, r.created_at,
    fixed1(r.first_review_minutes), fixed1(r.intervene_hours), r.segment,
    r.overdue_minutes.toFixed(1), r.staff_id ?? '',
  ]);
}

export function overdueSummary(checks: CheckRow[], rules: Map<string, ReviewRule>): {
  overdue: number;
  total: number;
  ratio: number;
} {
  let overdue = 0;
  for (const c of checks) {
    if (judgeOverdue(c, rules.get(ruleKey(c.service_line, c.severity))).segment !== null) overdue += 1;
  }
  return { overdue, total: checks.length, ratio: checks.length === 0 ? 0 : overdue / checks.length };
}
