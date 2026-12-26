// 等价实现的数据契约（字段名与 02_input/docs/字段字典.md 一致；类型写法与参考实现各自独立）。

export const ALL = '全部';
export const UNKNOWN_L2 = '其他';

export const CHANNELS = ['到店体检', '企业团检', '社区筛查', '上门采样'] as const;
export const SERVICE_LINES = ['基础体检', '肿瘤筛查', '慢病随访', '体重管理'] as const;
export const SEVERITIES = ['L1', 'L2', 'L3', 'L4'] as const;
export const METRIC_L1S = [
  '血压', '空腹血糖', '血脂', '体重指数', '肝功能', '肾功能',
  '甲状腺', '血常规', '尿常规', '骨密度', '心电图', '肺功能',
] as const;
export const METRIC_L2S = [
  '收缩压', '舒张压', '脉压差',
  '空腹血糖', '餐后血糖', '糖化血红蛋白',
  '总胆固醇', '甘油三酯', '低密度脂蛋白', '高密度脂蛋白',
  '体重指数', '腰围', '体脂率',
  '谷丙转氨酶', '谷草转氨酶', '总胆红素', '白蛋白',
  '肌酐', '尿素氮', '尿酸', '肾小球滤过率',
  '促甲状腺激素', '游离甲状腺素', '游离三碘甲状腺原氨酸',
  '血红蛋白', '白细胞计数', '血小板计数', '中性粒细胞比例',
  '尿蛋白', '尿潜血', '尿糖',
  '骨密度T值', '骨密度Z值', '骨硬化指数',
  '心率', 'PR间期', 'QT间期', 'ST段',
  '用力肺活量', '第一秒用力呼气容积', '一秒率', '肺弥散量',
] as const;

export type Channel = (typeof CHANNELS)[number];
export type Severity = (typeof SEVERITIES)[number];
export type Segment = '首次复核' | '干预' | '两者';
export type RangeKey = '7d' | '30d' | 'custom';

/** 一个个案（已清洗） */
export interface CheckRow {
  check_id: string;
  channel: string;
  subject_tier: string;
  site_code: string;
  service_line: string;
  metric_l1: string;
  metric_l2: string;
  severity: string;
  created_at: string;
  first_review_at: string | null;
  intervened_at: string | null;
  archived_at: string | null;
  status: string;
  staff_id: string | null;
  adherence: number | null;
  is_reflagged: boolean;
  reflag_count: number;
  cohort_id: string;
}

export interface Analyst {
  staff_id: string;
  shift: string;
  specialty: string;
  join_cohort: string;
  is_night_shift: boolean;
  active: boolean;
  city: string;
}

export interface EventRow {
  event_id: string;
  check_id: string;
  event_type: string;
  event_at: string;
  actor: string;
  from_shift: string | null;
  to_shift: string | null;
}

export interface ReviewRule {
  service_line: string;
  severity: string;
  first_review_limit_min: number;
  intervene_limit_hour: number;
  note: string;
}

export interface SiteRow {
  site_code: string;
  site_name: string;
  city: string;
  timezone: string;
}

export interface CleanStats {
  rows_raw: number;
  rows_unique: number;
  duplicate_rows: number;
  intervened_before_created: number;
  archived_without_first_review: number;
  cross_midnight: number;
  created_at_stored_utc: number;
  adherence_zero_placeholder: number;
  metric_l2_not_in_dictionary: number;
  reflag_event_only: number;
  cohort_duplicate_groups: number;
  inactive_staff_referenced: number;
  rules_obsolete_dropped: number;
  reflag_from_events: number;
  reflag_from_field: number;
}

export interface Dataset {
  checks: CheckRow[];
  staff: Analyst[];
  events: EventRow[];
  rules: ReviewRule[];
  sites: SiteRow[];
  stats: CleanStats;
  dataStart: string;
  dataEnd: string;
}

export interface FilterState {
  range: RangeKey;
  from: string | null;
  to: string | null;
  channel: string;
  category: string;
  severity: string;
}

export interface RangeWindow {
  from: string;
  to: string;
  valid: boolean;
  message: string | null;
}
