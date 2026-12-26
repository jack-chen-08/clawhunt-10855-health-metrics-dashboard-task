// 指标卡聚合：五个指标（个案总量、首次复核达标率、干预达标率、依从性均分、复查异常率）。
// 纯函数：入参是清洗后已筛过的数组与现行规则表，出参可直接序列化。

import { Check, ReviewRule, Severity } from '../data/types.ts';
import { parseWall } from '../data/clean.ts';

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

export function ruleKey(service_line: string, severity: Severity | string): string {
  return `${service_line}|${severity}`;
}

/** 现行规则索引：16 条，按（服务线 × 异常等级）唯一 */
export function indexRules(rules: ReviewRule[]): Map<string, ReviewRule> {
  const map = new Map<string, ReviewRule>();
  for (const r of rules) map.set(ruleKey(r.service_line, r.severity), r);
  return map;
}

/** 首次复核用时（分钟）＝first_review_at − created_at */
export function firstReviewMinutes(c: Check): number | null {
  if (!c.first_review_at) return null;
  return (parseWall(c.first_review_at) - parseWall(c.created_at)) / 60_000;
}

/** 干预用时（小时）＝intervened_at − created_at */
export function interveneHours(c: Check): number | null {
  if (!c.intervened_at) return null;
  return (parseWall(c.intervened_at) - parseWall(c.created_at)) / 3_600_000;
}

/** 达标判定：用时严格小于时限（等于时限算超时） */
export function isFirstReviewPass(minutes: number, limit: number): boolean {
  return minutes < limit;
}

export function isIntervenePass(hours: number, limit: number): boolean {
  return hours < limit;
}

export function computeKpis(checks: Check[], rules: Map<string, ReviewRule>): KpiResult {
  let reviewed = 0;
  let reviewPass = 0;
  let intervened = 0;
  let intervenePass = 0;
  let adherenceSum = 0;
  let adherenceN = 0;
  let archived = 0;
  let reflagged = 0;

  for (const c of checks) {
    const rule = rules.get(ruleKey(c.service_line, c.severity));
    const fm = firstReviewMinutes(c);
    if (fm !== null) {
      reviewed += 1;
      if (rule && isFirstReviewPass(fm, rule.first_review_limit_min)) reviewPass += 1;
    }
    const ih = interveneHours(c);
    if (ih !== null) {
      intervened += 1;
      if (rule && isIntervenePass(ih, rule.intervene_limit_hour)) intervenePass += 1;
    }
    if (c.adherence !== null) {
      adherenceSum += c.adherence;
      adherenceN += 1;
    }
    if (c.status === '已归档') {
      archived += 1;
      if (c.is_reflagged) reflagged += Math.max(1, c.reflag_count);
    }
  }

  return {
    total: checks.length,
    reviewed,
    unreviewed: checks.length - reviewed,
    first_review_pass_rate: reviewed === 0 ? null : reviewPass / reviewed,
    intervened,
    not_intervened: checks.length - intervened,
    intervene_pass_rate: intervened === 0 ? null : intervenePass / intervened,
    adherence_n: adherenceN,
    adherence_avg: adherenceN === 0 ? null : adherenceSum / adherenceN,
    archived,
    reflagged,
    reflag_rate: archived === 0 ? null : reflagged / archived,
  };
}
