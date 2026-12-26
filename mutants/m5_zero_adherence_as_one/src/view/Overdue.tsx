// 超时队列：表头固定、超时环节与异常等级有色块标签、列不截断；表尾合计行与页面、导出口径同一份数字。

import { useMemo } from 'react';
import { Check, ReviewRule } from '../data/types.ts';
import {
  OVERDUE_COLUMNS,
  buildOverdueQueue,
  overdueSummary,
  overdueToMatrix,
} from '../agg/review.ts';
import { PALETTE } from '../charts/palette.ts';
import { EmptyState } from './State.tsx';
import { Export } from './Export.tsx';

export interface OverdueProps {
  checks: Check[];
  rules: Map<string, ReviewRule>;
  tag: string;
}

const COLUMN_KEYS = [
  'check_id',
  'channel',
  'metric_l1',
  'severity',
  'created_at',
  'first_review_minutes',
  'intervene_hours',
  'segment',
  'overdue_minutes',
  'staff_id',
] as const;

export function Overdue({ checks, rules, tag }: OverdueProps) {
  const rows = useMemo(() => buildOverdueQueue(checks, rules), [checks, rules]);
  const summary = useMemo(() => overdueSummary(checks, rules), [checks, rules]);
  const matrix = useMemo(() => overdueToMatrix(rows), [rows]);

  if (checks.length === 0) {
    return (
      <main className="page" data-testid="page-overdue">
        <EmptyState title="当前筛选下没有个案" hint="放宽筛选后，超时队列会自动重算。" />
      </main>
    );
  }

  return (
    <main className="page" data-testid="page-overdue">
      <header className="page-head">
        <h2 className="page-title">
          超时队列
          <span className="page-sub">
            超时 {summary.overdue} 条 / 合计 {summary.total} 条（占比 {(summary.ratio * 100).toFixed(1)}%）
          </span>
        </h2>
        <Export filename={`超时队列_${tag}.csv`} columns={OVERDUE_COLUMNS} rows={matrix} testId="export-overdue" />
      </header>

      {rows.length === 0 ? (
        <EmptyState title="没有超时个案" hint="当前筛选范围内，首次复核与干预均在时限内完成。" />
      ) : (
        <div className="table-wrap" data-testid="overdue-table-wrap">
          <table className="queue-table" data-testid="overdue-table">
            <thead>
              <tr>
                {OVERDUE_COLUMNS.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.check_id} data-testid="overdue-row">
                  <td className="mono">{r.check_id}</td>
                  <td>{r.channel}</td>
                  <td>{r.metric_l1}</td>
                  <td>
                    <span
                      className="tag"
                      data-testid="severity-tag"
                      style={{ backgroundColor: PALETTE.severity[r.severity], color: '#FFFFFF' }}
                    >
                      {r.severity}
                    </span>
                  </td>
                  <td className="mono">{r.created_at}</td>
                  <td className="num">{r.first_review_minutes === null ? '—' : r.first_review_minutes.toFixed(1)}</td>
                  <td className="num">{r.intervene_hours === null ? '—' : r.intervene_hours.toFixed(1)}</td>
                  <td>
                    <span
                      className="tag"
                      data-testid="segment-tag"
                      style={{ backgroundColor: PALETTE.segment[r.segment], color: '#FFFFFF' }}
                    >
                      {r.segment}
                    </span>
                  </td>
                  <td className="num">{r.overdue_minutes.toFixed(1)}</td>
                  <td>{r.staff_id ?? '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr data-testid="overdue-total-row">
                <td colSpan={8} className="total-label">
                  合计（超时个案）
                </td>
                <td className="num total-value">{summary.overdue}</td>
                <td>{summary.total} 条范围内</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </main>
  );
}

export const OVERDUE_COLUMN_KEYS = COLUMN_KEYS;
