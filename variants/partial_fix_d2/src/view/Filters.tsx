// 四组筛选（时间、渠道、分类、异常等级）与地址栏参数双向绑定。
// 参数名固定：range / channel / category / severity（自定义区间另带 from / to）。清空参数即回默认 30 日 × 全部。

import { useEffect } from 'react';
import {
  ALL,
  CHANNELS,
  FilterState,
  METRIC_L1S,
  SEVERITIES,
  RangeKey,
} from '../data/types.ts';

export const DEFAULT_FILTERS: FilterState = {
  range: '30d',
  from: null,
  to: null,
  channel: ALL,
  category: ALL,
  severity: ALL,
};

/** 地址栏 → FilterState：非法值一律回落默认，不抛错 */
export function parseFiltersFromSearch(search: string): FilterState {
  const q = new URLSearchParams(search);
  const rangeRaw = q.get('range');
  const range: RangeKey = rangeRaw === '7d' || rangeRaw === 'custom' ? rangeRaw : '30d';
  const channel = q.get('channel') ?? ALL;
  const category = q.get('category') ?? ALL;
  const severity = q.get('severity') ?? ALL;
  return {
    range,
    from: q.get('from'),
    to: q.get('to'),
    channel: (CHANNELS as string[]).includes(channel) ? channel : ALL,
    category: METRIC_L1S.includes(category) ? category : ALL,
    severity: (SEVERITIES as string[]).includes(severity) ? severity : ALL,
  };
}

/** FilterState → 地址栏查询串；默认值不写进地址栏，链接最短 */
export function toSearchOf(f: FilterState): string {
  const q = new URLSearchParams();
  if (f.range !== DEFAULT_FILTERS.range) q.set('range', f.range);
  if (f.range === 'custom') {
    if (f.from) q.set('from', f.from);
    if (f.to) q.set('to', f.to);
  }
  if (f.channel !== ALL) q.set('channel', f.channel);
  if (f.category !== ALL) q.set('category', f.category);
  if (f.severity !== ALL) q.set('severity', f.severity);
  const s = q.toString();
  return s ? `?${s}` : '';
}

export interface FiltersProps {
  filters: FilterState;
  dataStart: string;
  dataEnd: string;
  onChange: (next: FilterState) => void;
}

export function Filters({ filters, dataStart, dataEnd, onChange }: FiltersProps) {
  // 地址栏与状态双向绑定：状态变了就写回地址栏（replaceState，不刷页）
  useEffect(() => {
    const next = toSearchOf(filters);
    const cur = window.location.search;
    if (next !== cur) {
      window.history.replaceState(null, '', `${window.location.pathname}${next}${window.location.hash}`);
    }
  }, [filters]);

  const setRange = (range: RangeKey) => {
    if (range === 'custom') {
      onChange({
        ...filters,
        range,
        from: filters.from ?? filters.to ?? dataEnd,
        to: filters.to ?? filters.from ?? dataEnd,
      });
      return;
    }
    onChange({ ...filters, range, from: null, to: null });
  };

  return (
    <section className="filters" data-testid="filters">
      <div className="filter-group" data-testid="filter-range">
        <span className="filter-label">时间范围</span>
        <div className="segmented">
          <button
            type="button"
            data-testid="range-7d"
            className={filters.range === '7d' ? 'active' : ''}
            onClick={() => setRange('7d')}
          >
            近 7 日
          </button>
          <button
            type="button"
            data-testid="range-30d"
            className={filters.range === '30d' ? 'active' : ''}
            onClick={() => setRange('30d')}
          >
            近 30 日
          </button>
          <button
            type="button"
            data-testid="range-custom"
            className={filters.range === 'custom' ? 'active' : ''}
            onClick={() => setRange('custom')}
          >
            自定义区间
          </button>
        </div>
        {filters.range === 'custom' && (
          <div className="custom-range">
            <input
              type="date"
              data-testid="from-date"
              aria-label="起始日期"
              value={filters.from ?? ''}
              min={dataStart}
              max={dataEnd}
              onChange={(e) => onChange({ ...filters, from: e.target.value })}
            />
            <span className="dash">至</span>
            <input
              type="date"
              data-testid="to-date"
              aria-label="结束日期"
              value={filters.to ?? ''}
              min={dataStart}
              max={dataEnd}
              onChange={(e) => onChange({ ...filters, to: e.target.value })}
            />
          </div>
        )}
      </div>

      <label className="filter-group">
        <span className="filter-label">渠道</span>
        <select
          data-testid="filter-channel"
          value={filters.channel}
          onChange={(e) => onChange({ ...filters, channel: e.target.value })}
        >
          <option value={ALL}>全部渠道</option>
          {CHANNELS.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>

      <label className="filter-group">
        <span className="filter-label">指标大类</span>
        <select
          data-testid="filter-category"
          value={filters.category}
          onChange={(e) => onChange({ ...filters, category: e.target.value })}
        >
          <option value={ALL}>全部大类</option>
          {METRIC_L1S.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>

      <label className="filter-group">
        <span className="filter-label">异常等级</span>
        <select
          data-testid="filter-severity"
          value={filters.severity}
          onChange={(e) => onChange({ ...filters, severity: e.target.value })}
        >
          <option value={ALL}>全部等级</option>
          {SEVERITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>

      <button
        type="button"
        className="reset"
        data-testid="filter-reset"
        onClick={() => onChange({ ...DEFAULT_FILTERS })}
      >
        清除筛选
      </button>
    </section>
  );
}
