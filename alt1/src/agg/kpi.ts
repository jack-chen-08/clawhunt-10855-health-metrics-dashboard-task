// 指标卡五指标（等价实现）：一次遍历累加，用计数器对象而不是分散变量。

import { CheckRow, ReviewRule } from '../data/types.ts';
import { toSeconds } from '../data/clock.ts';

export interface KpiResult {
  total: number;
  reviewed: number;
  unreviewed: number;
  first_review_pass_rate: number | null;
  intervened: number;
  not_intervened: number;
  intervene_pass_rate: number | null;
  adherence_n: number;
  adherence_avg: number | null;
  archived: number;
  reflagged: number;
  reflag_rate: number | null;
}

export function ruleKey(service_line: string, severity: string): string {
  return `${service_line}|${severity}`;
}

export function indexRules(rules: ReviewRule[]): Map<string, ReviewRule> {
  const index = new Map<string, ReviewRule>();
  for (const r of rules) index.set(ruleKey(r.service_line, r.severity), r);
  return index;
}

export function firstReviewMinutes(c: CheckRow): number | null {
  return c.first_review_at === null ? null : (toSeconds(c.first_review_at) - toSeconds(c.created_at)) / 60;
}

export function interveneHours(c: CheckRow): number | null {
  return c.intervened_at === null ? null : (toSeconds(c.intervened_at) - toSeconds(c.created_at)) / 3600;
}

/** 达标 = 用时严格小于时限；等于时限算超时（与超时判定的 >= 严格互补） */
export function isFirstReviewPass(minutes: number, limit: number): boolean {
  return minutes < limit;
}

export function isIntervenePass(hours: number, limit: number): boolean {
  return hours < limit;
}

interface Tally {
  reviewed: number;
  reviewPass: number;
  intervened: number;
  intervenePass: number;
  adherenceSum: number;
  adherenceN: number;
  archived: number;
  reflagged: number;
}

export function computeKpis(checks: CheckRow[], rules: Map<string, ReviewRule>): KpiResult {
  const t: Tally = {
    reviewed: 0, reviewPass: 0, intervened: 0, intervenePass: 0,
    adherenceSum: 0, adherenceN: 0, archived: 0, reflagged: 0,
  };
  for (const c of checks) {
    const rule = rules.get(ruleKey(c.service_line, c.severity));
    const fm = firstReviewMinutes(c);
    if (fm !== null) {
      t.reviewed += 1;
      if (rule !== undefined && isFirstReviewPass(fm, rule.first_review_limit_min)) t.reviewPass += 1;
    }
    const ih = interveneHours(c);
    if (ih !== null) {
      t.intervened += 1;
      if (rule !== undefined && isIntervenePass(ih, rule.intervene_limit_hour)) t.intervenePass += 1;
    }
    if (c.adherence !== null) {
      t.adherenceSum += c.adherence;
      t.adherenceN += 1;
    }
    if (c.status === '已归档') {
      t.archived += 1;
      if (c.is_reflagged) t.reflagged += 1;
    }
  }
  const total = checks.length;
  return {
    total,
    reviewed: t.reviewed,
    unreviewed: total - t.reviewed,
    first_review_pass_rate: t.reviewed === 0 ? null : t.reviewPass / t.reviewed,
    intervened: t.intervened,
    not_intervened: total - t.intervened,
    intervene_pass_rate: t.intervened === 0 ? null : t.intervenePass / t.intervened,
    adherence_n: t.adherenceN,
    adherence_avg: t.adherenceN === 0 ? null : t.adherenceSum / t.adherenceN,
    archived: t.archived,
    reflagged: t.reflagged,
    reflag_rate: t.archived === 0 ? null : t.reflagged / t.archived,
  };
}
