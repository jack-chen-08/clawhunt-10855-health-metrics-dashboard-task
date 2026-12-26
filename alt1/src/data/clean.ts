// CSV 扫描 + 清洗（等价实现自己的写法）。
// 扫描器：单遍字符状态机（不进正则、不 split 整表），引号内 "" 转义、CRLF/LF 均可。
// 清洗：五份表的归一规则与 02_input/docs/数据说明.md 同口径，顺序固定。

import {
  Analyst,
  CheckRow,
  CleanStats,
  Dataset,
  EventRow,
  METRIC_L2S,
  ReviewRule,
  SiteRow,
  UNKNOWN_L2,
} from './types.ts';
import { dayOf, fromSeconds, toSeconds } from './clock.ts';

export type RawText = Record<string, string>;

export function scanCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i += 1;
        continue;
      }
      cell += ch;
      i += 1;
      continue;
    }
    if (ch === '"' && cell.length === 0) {
      quoted = true;
      i += 1;
      continue;
    }
    if (ch === ',') {
      row.push(cell);
      cell = '';
      i += 1;
      continue;
    }
    if (ch === '\r') {
      i += 1;
      continue;
    }
    if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
      continue;
    }
    cell += ch;
    i += 1;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** 只保留含某些行的子集再解析（事件表 8 万行里只有复查异常事件参与计算） */
function scanCsvFiltered(text: string, needle: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const lines = src.split('\n');
  const keep: string[] = [lines[0]];
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].indexOf(needle) >= 0) keep.push(lines[i]);
  }
  return scanCsv(keep.join('\n'));
}

export interface Table {
  head: string[];
  cells: string[][];
}

export function table(text: string): Table {
  const rows = scanCsv(text);
  const head = rows.length > 0 ? rows[0] : [];
  return { head, cells: rows.slice(1) };
}

/** 行 → 记录（用列名索引，缺列按空串） */
export function recordsOf(t: Table): RawText[] {
  return t.cells.map((cells) => {
    const rec: RawText = {};
    for (let c = 0; c < t.head.length; c += 1) rec[t.head[c]] = cells[c] ?? '';
    return rec;
  });
}

const TZ_MINUTES: Record<string, number> = { 'Asia/Shanghai': 480, 'Asia/Chongqing': 480, UTC: 0 };

function nullable(s: string): string | null {
  return s === '' ? null : s;
}

function numberOrNull(s: string): number | null {
  return s === '' ? null : Number(s);
}

const KNOWN_L2 = new Set<string>(METRIC_L2S);

export interface CleanOutcome {
  checks: CheckRow[];
  stats: CleanStats;
}

export function readSites(text: string): SiteRow[] {
  return recordsOf(table(text)).map((r) => ({
    site_code: r.site_code,
    site_name: r.site_name,
    city: r.city,
    timezone: r.timezone || 'Asia/Shanghai',
  }));
}

export function readStaff(text: string): Analyst[] {
  return recordsOf(table(text)).map((r) => ({
    staff_id: r.staff_id,
    shift: r.shift,
    specialty: r.specialty,
    join_cohort: r.join_cohort,
    is_night_shift: r.is_night_shift === '1',
    active: r.active === '1',
    city: r.city,
  }));
}

export function readRules(text: string): { rules: ReviewRule[]; dropped: number } {
  const rules: ReviewRule[] = [];
  let dropped = 0;
  for (const r of recordsOf(table(text))) {
    if ((r.note ?? '').slice(0, 2) !== '现行') {
      dropped += 1;
      continue;
    }
    rules.push({
      service_line: r.service_line,
      severity: r.severity,
      first_review_limit_min: Number(r.first_review_limit_min),
      intervene_limit_hour: Number(r.intervene_limit_hour),
      note: r.note,
    });
  }
  return { rules, dropped };
}

export function readReflagEvents(text: string): EventRow[] {
  const rows = scanCsvFiltered(text, '复查异常');
  const head = rows[0] ?? [];
  return recordsOf({ head, cells: rows.slice(1) }).map((r) => ({
    event_id: r.event_id,
    check_id: r.check_id,
    event_type: r.event_type,
    event_at: r.event_at,
    actor: r.actor,
    from_shift: nullable(r.from_shift),
    to_shift: nullable(r.to_shift),
  }));
}

/**
 * 个案表清洗。顺序与口径：
 *  1. check_id 去重（保留首见），重复计数
 *  2. created_at 带 Z 后缀的按站点时区换回本地挂钟时间（Z 是 UTC）
 *  3. intervened_at 早于 created_at 的坏行剔除
 *  4. adherence=0 视为未评分 → null
 *  5. metric_l2 不在字典内的错字 → 「其他」
 */
export function cleanChecks(text: string, sites: SiteRow[]): CleanOutcome {
  const tzOfSite = new Map(sites.map((s) => [s.site_code, s.timezone]));
  const recs = recordsOf(table(text));
  const seen = new Set<string>();
  const checks: CheckRow[] = [];
  const cohortTally = new Map<string, number>();
  let duplicates = 0;
  let badOrder = 0;
  let utcShifted = 0;
  let zeroScore = 0;
  let unknownL2 = 0;

  for (const r of recs) {
    if (seen.has(r.check_id)) {
      duplicates += 1;
      continue;
    }
    seen.add(r.check_id);
    cohortTally.set(r.cohort_id, (cohortTally.get(r.cohort_id) ?? 0) + 1);

    let created = r.created_at;
    if (created.endsWith('Z')) {
      const minutes = TZ_MINUTES[tzOfSite.get(r.site_code) ?? 'Asia/Shanghai'] ?? 480;
      created = fromSeconds(toSeconds(created) + minutes * 60);
      utcShifted += 1;
    }
    const createdSec = toSeconds(created);
    if (r.intervened_at && toSeconds(r.intervened_at) < createdSec) {
      badOrder += 1;
      continue;
    }

    let adherence = numberOrNull(r.adherence);
    if (adherence === 0) {
      zeroScore += 1;
      adherence = null;
    }

    let metricL2 = r.metric_l2;
    if (!KNOWN_L2.has(metricL2)) {
      unknownL2 += 1;
      metricL2 = UNKNOWN_L2;
    }

    checks.push({
      check_id: r.check_id,
      channel: r.channel,
      subject_tier: r.subject_tier,
      site_code: r.site_code,
      service_line: r.service_line,
      metric_l1: r.metric_l1,
      metric_l2: metricL2,
      severity: r.severity,
      created_at: created,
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

  let archivedWithoutReview = 0;
  let crossMidnight = 0;
  for (const c of checks) {
    if (c.status === '已归档' && c.first_review_at === null) archivedWithoutReview += 1;
    if (c.archived_at !== null && dayOf(c.archived_at) !== dayOf(c.created_at)) crossMidnight += 1;
  }
  let cohortGroups = 0;
  for (const n of cohortTally.values()) if (n > 1) cohortGroups += 1;

  const stats: CleanStats = {
    rows_raw: recs.length,
    rows_unique: checks.length,
    duplicate_rows: duplicates,
    intervened_before_created: badOrder,
    archived_without_first_review: archivedWithoutReview,
    cross_midnight: crossMidnight,
    created_at_stored_utc: utcShifted,
    adherence_zero_placeholder: zeroScore,
    metric_l2_not_in_dictionary: unknownL2,
    reflag_event_only: 0,
    cohort_duplicate_groups: cohortGroups,
    inactive_staff_referenced: 0,
    rules_obsolete_dropped: 0,
    reflag_from_events: 0,
    reflag_from_field: 0,
  };
  return { checks, stats };
}

/** 复查异常以事件表为准：归档后 0~72 小时内出现「复查异常」事件即算（同一 case 多条只算一次） */
export function markReflags(checks: CheckRow[], events: EventRow[], stats: CleanStats): void {
  const archivedAt = new Map(checks.map((c) => [c.check_id, c.archived_at]));
  const flagged = new Set<string>();
  for (const e of events) {
    if (e.event_type !== '复查异常') continue;
    const ar = archivedAt.get(e.check_id);
    if (ar === undefined || ar === null) continue;
    const hours = (toSeconds(e.event_at) - toSeconds(ar)) / 3600;
    if (hours >= 0 && hours <= 72) flagged.add(e.check_id);
  }
  const byField = checks.filter((c) => c.is_reflagged).length;
  let eventOnly = 0;
  for (const c of checks) {
    const hit = flagged.has(c.check_id);
    if (hit && !c.is_reflagged) eventOnly += 1;
    c.is_reflagged = hit;
  }
  stats.reflag_from_field = byField;
  stats.reflag_from_events = flagged.size;
  stats.reflag_event_only = eventOnly;
}

/** 五份 CSV 原文 → 可聚合数据集（页面与命令行复算走同一条路径） */
export function assembleDataset(raw: RawText): Dataset {
  const sites = readSites(raw['sites.csv']);
  const staff = readStaff(raw['staff.csv']);
  const ruleRes = readRules(raw['review_rules.csv']);
  const events = readReflagEvents(raw['check_events.csv']);
  const { checks, stats } = cleanChecks(raw['checks.csv'], sites);
  stats.rules_obsolete_dropped = ruleRes.dropped;
  markReflags(checks, events, stats);
  const inactive = new Set(staff.filter((s) => !s.active).map((s) => s.staff_id));
  const touched = new Set<string>();
  for (const c of checks) if (c.staff_id !== null && inactive.has(c.staff_id)) touched.add(c.staff_id);
  stats.inactive_staff_referenced = touched.size;

  const days = checks.map((c) => dayOf(c.created_at)).sort();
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
