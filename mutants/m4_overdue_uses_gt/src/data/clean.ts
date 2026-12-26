// 清洗层：去重、坏行剔除、时区换算、枚举归一、空值处理。
// 所有时间一律按「本地挂钟时间」处理：解析用 Date.UTC 做纯算术，不依赖运行环境的时区，
// 也不调用 toISOString() 做日期归属（那会把本地日期换成 UTC 日期）。

import {
  Analyst,
  Check,
  CheckEvent,
  CleanStats,
  Dataset,
  ReviewRule,
  Site,
  Severity,
  METRIC_L2S,
  UNKNOWN_CATEGORY,
} from './types.ts';
import { parseCsv, toRecords } from './loadCsv.ts';

const TZ_OFFSET_MIN: Record<string, number> = {
  'Asia/Shanghai': 480,
  'Asia/Chongqing': 480,
  UTC: 0,
};

/** 'YYYY-MM-DD HH:MM:SS' 或 'YYYY-MM-DDTHH:MM:SSZ' → 毫秒（把挂钟时间当成 UTC 做算术） */
export function parseWall(s: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(s);
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
}

export function formatWall(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ` +
    `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`
  );
}

/** 本地日期字符串 'YYYY-MM-DD'（来自本地挂钟时间，不是 UTC） */
export function dayOf(ms: number): string {
  return formatWall(ms).slice(0, 10);
}

export function dayOfWall(s: string): string {
  return s.slice(0, 10);
}

/** 时间戳原文带 Z 后缀（时区错位陷阱）时按站点时区换回本地挂钟时间 */
export function normalizeCreated(raw: string, tz: string): { value: string; converted: boolean } {
  if (raw.endsWith('Z')) {
    const off = TZ_OFFSET_MIN[tz] ?? 480;
    return { value: formatWall(parseWall(raw) + off * 60_000), converted: true };
  }
  return { value: raw, converted: false };
}

const num = (s: string): number | null => (s === '' ? null : Number(s));
const nullable = (s: string): string | null => (s === '' ? null : s);

export function cleanSites(records: Record<string, string>[]): Site[] {
  return records.map((r) => ({
    site_code: r.site_code,
    site_name: r.site_name,
    city: r.city,
    timezone: r.timezone || 'Asia/Shanghai',
  }));
}

export function cleanStaff(records: Record<string, string>[]): Analyst[] {
  return records.map((r) => ({
    staff_id: r.staff_id,
    shift: r.shift,
    specialty: r.specialty,
    join_cohort: r.join_cohort,
    is_night_shift: r.is_night_shift === '1',
    active: r.active === '1',
    city: r.city,
  }));
}

/** 复核规则：按 note 前缀过滤，只留 note 以「现行」开头的 16 条（4 服务线 × 4 异常等级） */
export function cleanRules(records: Record<string, string>[]): {
  rules: ReviewRule[];
  dropped: number;
} {
  const rules: ReviewRule[] = [];
  let dropped = 0;
  for (const r of records) {
    if (!(r.note ?? '').startsWith('现行')) {
      dropped += 1;
      continue;
    }
    rules.push({
      service_line: r.service_line,
      severity: r.severity as Severity,
      first_review_limit_min: Number(r.first_review_limit_min),
      intervene_limit_hour: Number(r.intervene_limit_hour),
      note: r.note,
    });
  }
  return { rules, dropped };
}

export function cleanEvents(records: Record<string, string>[]): CheckEvent[] {
  return records.map((r) => ({
    event_id: r.event_id,
    check_id: r.check_id,
    event_type: r.event_type,
    event_at: r.event_at,
    actor: r.actor,
    from_shift: nullable(r.from_shift),
    to_shift: nullable(r.to_shift),
  }));
}

export interface CleanResult {
  checks: Check[];
  stats: CleanStats;
}

/**
 * 个案表清洗，顺序固定：
 *  ① 按 check_id 去重（保留首次出现）
 *  ② 剔除 intervened_at 早于 created_at 的坏行
 *  ③ created_at 带 Z 后缀的按站点时区换回本地挂钟时间
 *  ④ adherence 为 0 视为未评分（null），不得当 1 分
 *  ⑤ metric_l2 不在字典内（错字）归入「其他」
 *  ⑥ 复查异常以事件表为准（在 assembleDataset 里覆盖字段）
 */
export function cleanChecks(
  records: Record<string, string>[],
  sites: Site[],
): CleanResult {
  const tzBySite = new Map(sites.map((s) => [s.site_code, s.timezone]));
  const seen = new Set<string>();
  const out: Check[] = [];
  let duplicates = 0;
  let badRows = 0;
  let utcConverted = 0;
  let adherenceZero = 0;
  let l2Unknown = 0;
  const cohortCounter = new Map<string, number>();

  for (const r of records) {
    if (seen.has(r.check_id)) {
      duplicates += 1;
      continue;
    }
    seen.add(r.check_id);
    cohortCounter.set(r.cohort_id, (cohortCounter.get(r.cohort_id) ?? 0) + 1);

    const tz = tzBySite.get(r.site_code) ?? 'Asia/Shanghai';
    const created = normalizeCreated(r.created_at, tz);
    if (created.converted) utcConverted += 1;

    const createdMs = parseWall(created.value);
    if (r.intervened_at && parseWall(r.intervened_at) < createdMs) {
      badRows += 1;
      continue;
    }

    let adherence = num(r.adherence);
    if (adherence === 0) {
      adherenceZero += 1;
      adherence = null;
    }

    let metricL2 = r.metric_l2;
    if (!METRIC_L2S.includes(metricL2)) {
      l2Unknown += 1;
      metricL2 = UNKNOWN_CATEGORY;
    }

    out.push({
      check_id: r.check_id,
      channel: r.channel,
      subject_tier: r.subject_tier,
      site_code: r.site_code,
      service_line: r.service_line,
      metric_l1: r.metric_l1,
      metric_l2: metricL2,
      severity: r.severity as Severity,
      created_at: created.value,
      first_review_at: nullable(r.first_review_at),
      intervened_at: nullable(r.intervened_at),
      archived_at: nullable(r.archived_at),
      status: r.status,
      staff_id: nullable(r.staff_id),
      adherence,
      is_reflagged: r.is_reflagged === '1',
      reflag_count: Number(r.reflag_count || '0'),
      cohort_id: r.cohort_id,
    });
  }

  // 计数类统计（与生成端事实交叉核对）
  let archivedWithoutReview = 0;
  let crossMidnight = 0;
  for (const c of out) {
    if (c.status === '已归档' && c.first_review_at === null) archivedWithoutReview += 1;
    if (c.archived_at && c.archived_at.slice(0, 10) !== c.created_at.slice(0, 10)) crossMidnight += 1;
  }
  const cohortCount = cohortCounter;
  let cohortGroups = 0;
  for (const n of cohortCount.values()) if (n > 1) cohortGroups += 1;

  const stats: CleanStats = {
    rows_raw: records.length,
    rows_unique: out.length,
    duplicate_rows: duplicates,
    intervened_before_created: badRows,
    archived_without_first_review: archivedWithoutReview,
    cross_midnight: crossMidnight,
    created_at_stored_utc: utcConverted,
    adherence_zero_placeholder: adherenceZero,
    metric_l2_not_in_dictionary: l2Unknown,
    reflag_event_only: 0,
    cohort_duplicate_groups: cohortGroups,
    inactive_staff_referenced: 0,
    rules_obsolete_dropped: 0,
    reflag_from_events: 0,
    reflag_from_field: 0,
  };

  return { checks: out, stats };
}

/**
 * 首屏只解析与判定有关的事件行：事件表 89,800 行里只有「复查异常」这类事件参与
 * 复查异常率，先按行预筛，再交给同一条 CSV 解析器（引号转义等规则不变）。
 * 需要全部事件时用 cleanEvents，语义不受影响。
 */
export function parseReflagEvents(raw: string): CheckEvent[] {
  const lines = raw.split('\n');
  if (lines.length === 0) return [];
  const kept: string[] = [lines[0]];
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].indexOf('复查异常') >= 0) kept.push(lines[i]);
  }
  return cleanEvents(toRecords(parseCsv(kept.join('\n'))));
}

/** 复查异常判定：以事件表为准（归档后 72 小时内出现「复查异常」事件即算） */
export function applyReflagFromEvents(checks: Check[], events: CheckEvent[], stats: CleanStats): void {
  const archivedAt = new Map(checks.map((c) => [c.check_id, c.archived_at]));
  const reflagged = new Set<string>();
  for (const e of events) {
    if (e.event_type !== '复查异常') continue;
    const ar = archivedAt.get(e.check_id);
    if (!ar) continue;
    const deltaH = (parseWall(e.event_at) - parseWall(ar)) / 3_600_000;
    if (deltaH >= 0 && deltaH <= 72) reflagged.add(e.check_id);
  }
  let only = 0;
  const fieldCount = checks.filter((c) => c.is_reflagged).length;
  for (const c of checks) {
    const byEvent = reflagged.has(c.check_id);
    if (byEvent && !c.is_reflagged) only += 1;
    c.is_reflagged = byEvent;
  }
  stats.reflag_from_events = reflagged.size;
  stats.reflag_event_only = only;
  stats.reflag_from_field = fieldCount;
}

export function inactiveStaffReferenced(checks: Check[], staff: Analyst[]): number {
  const inactive = new Set(staff.filter((s) => !s.active).map((s) => s.staff_id));
  const seen = new Set<string>();
  for (const c of checks) if (c.staff_id && inactive.has(c.staff_id)) seen.add(c.staff_id);
  return seen.size;
}

export interface RawBundle {
  'checks.csv': string;
  'staff.csv': string;
  'check_events.csv': string;
  'review_rules.csv': string;
  'sites.csv': string;
}

/** 把五份 CSV 原文清洗成可聚合的 Dataset（浏览器与命令行复算共用同一条路径） */
export function assembleDataset(raw: RawBundle): Dataset {
  const sites = cleanSites(toRecords(parseCsv(raw['sites.csv'])));
  const staff = cleanStaff(toRecords(parseCsv(raw['staff.csv'])));
  const ruleRes = cleanRules(toRecords(parseCsv(raw['review_rules.csv'])));
  const events = parseReflagEvents(raw['check_events.csv']);
  const { checks, stats } = cleanChecks(toRecords(parseCsv(raw['checks.csv'])), sites);
  stats.rules_obsolete_dropped = ruleRes.dropped;
  stats.reflag_from_field = checks.filter((c) => c.is_reflagged).length;
  applyReflagFromEvents(checks, events, stats);
  stats.inactive_staff_referenced = inactiveStaffReferenced(checks, staff);

  const days = checks.map((c) => c.created_at.slice(0, 10)).sort();
  return {
    checks,
    staff,
    events,
    rules: ruleRes.rules,
    sites,
    stats,
    dataStart: days[0],
    dataEnd: days[days.length - 1],
  };
}
