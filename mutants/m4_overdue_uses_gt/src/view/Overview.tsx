// 总览页：五张指标卡 + 折线（按日）与分类分布左右并排等宽高等 + 热力图在折线下方与折线同宽。

import { useMemo } from 'react';
import { Check, FilterState, RangeWindow, ReviewRule } from '../data/types.ts';
import { computeKpis } from '../agg/kpi.ts';
import { top8 } from '../agg/category.ts';
import { dailyCounts, heatMatrix } from '../agg/trend.ts';
import { lineSpec } from '../charts/lineSpec.ts';
import { barSpec } from '../charts/barSpec.ts';
import { heatmapSpec } from '../charts/heatmapSpec.ts';
import { EChart } from './EChart.tsx';
import { EmptyState, RangeNotice } from './State.tsx';

export interface OverviewProps {
  checks: Check[];
  rules: Map<string, ReviewRule>;
  window: RangeWindow;
  filters: FilterState;
}

const pct = (v: number | null) => (v === null ? '—' : `${(v * 100).toFixed(1)}%`);
const num = (v: number) => v.toLocaleString('en-US');

interface CardDef {
  key: string;
  label: string;
  value: string;
  raw: string;
  note: string;
}

export function Overview({ checks, rules, window, filters }: OverviewProps) {
  const k = useMemo(() => computeKpis(checks, rules), [checks, rules]);
  const top = useMemo(() => top8(checks), [checks]);
  const trend = useMemo(() => dailyCounts(checks, window), [checks, window]);
  const heat = useMemo(() => heatMatrix(checks), [checks]);

  const cards: CardDef[] = [
    {
      key: 'total',
      label: '个案总量',
      value: num(k.total),
      raw: String(k.total),
      note: `已复核 ${num(k.reviewed)} · 未复核 ${num(k.unreviewed)}`,
    },
    {
      key: 'first-review',
      label: '首次复核达标率',
      value: pct(k.first_review_pass_rate),
      raw: String(k.first_review_pass_rate ?? ''),
      note: `分母 ${num(k.reviewed)} 条已复核`,
    },
    {
      key: 'intervene',
      label: '干预达标率',
      value: pct(k.intervene_pass_rate),
      raw: String(k.intervene_pass_rate ?? ''),
      note: `分母 ${num(k.intervened)} 条已干预`,
    },
    {
      key: 'adherence',
      label: '依从性均分',
      value: k.adherence_avg === null ? '—' : k.adherence_avg.toFixed(2),
      raw: String(k.adherence_avg ?? ''),
      note: `有效评分 ${num(k.adherence_n)} 条（0 分视为未评）`,
    },
    {
      key: 'reflag',
      label: '复查异常率',
      value: pct(k.reflag_rate),
      raw: String(k.reflag_rate ?? ''),
      note: `${num(k.reflagged)} / ${num(k.archived)} 条已归档（按个案去重）`,
    },
  ];

  if (!window.valid) {
    return (
      <main className="page" data-testid="page-overview">
        <RangeNotice message={window.message ?? '区间不可用'} />
      </main>
    );
  }

  return (
    <main className="page" data-testid="page-overview">
      <section className="kpi-row" data-testid="kpi-row">
        {cards.map((c) => (
          <article className="kpi-card" key={c.key} data-testid={`kpi-${c.key}`}>
            <p className="kpi-label">{c.label}</p>
            <p className="kpi-value" data-testid={`kpi-value-${c.key}`} data-value={c.raw}>
              {c.value}
            </p>
            <p className="kpi-note">{c.note}</p>
          </article>
        ))}
      </section>

      {checks.length === 0 ? (
        <EmptyState
          title="当前筛选下没有个案"
          hint="试着放宽时间范围、或把渠道 / 指标大类 / 异常等级改回「全部」。"
        />
      ) : (
        <>
          <section className="chart-grid" data-testid="chart-grid">
            <article className="card card-trend" data-testid="card-trend">
              <h2 className="card-title">按日个案量</h2>
              <EChart testId="chart-trend" option={lineSpec(trend)} height={300} />
            </article>
            <article className="card card-category" data-testid="card-category">
              <h2 className="card-title">
                指标大类 Top 8
                {filters.category !== '全部' ? <span className="tag tag-filter">已按大类收窄</span> : null}
              </h2>
              <EChart testId="chart-category" option={barSpec(top)} height={300} />
            </article>
            <article className="card card-heat" data-testid="card-heat">
              <h2 className="card-title">按小时个案量热力（星期一至星期日）</h2>
              <EChart testId="chart-heat" option={heatmapSpec(heat)} height={260} />
            </article>
          </section>
        </>
      )}
    </main>
  );
}
