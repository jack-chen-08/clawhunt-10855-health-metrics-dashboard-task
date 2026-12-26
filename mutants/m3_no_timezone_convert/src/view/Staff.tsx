// 班次与健康管理师：复核班组达标率、负载—依从性散点（可点选），点中后右侧展开最近 10 条个案，再点一次取消。

import { useCallback, useMemo, useState } from 'react';
import { Analyst, Check, ReviewRule } from '../data/types.ts';
import { recentCasesOf, shiftPassRates, staffPoints } from '../agg/staff.ts';
import { scatterSpec } from '../charts/scatterSpec.ts';
import { PALETTE } from '../charts/palette.ts';
import { EChart } from './EChart.tsx';
import { EmptyState } from './State.tsx';

export interface StaffProps {
  checks: Check[];
  staff: Analyst[];
  rules: Map<string, ReviewRule>;
}

export function Staff({ checks, staff, rules }: StaffProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const shifts = useMemo(() => shiftPassRates(checks, staff, rules), [checks, staff, rules]);
  const points = useMemo(() => staffPoints(checks, staff), [checks, staff]);
  const option = useMemo(() => scatterSpec(points), [points]);
  const recent = useMemo(
    () => (selected ? recentCasesOf(checks, selected, 10) : []),
    [checks, selected],
  );

  const onPointClick = useCallback((params: any) => {
    const id: string | undefined = params?.data?.name;
    if (!id) return;
    setSelected((prev) => (prev === id ? null : id));
  }, []);

  if (checks.length === 0) {
    return (
      <main className="page" data-testid="page-staff">
        <EmptyState title="当前筛选下没有个案" hint="放宽筛选后，班组达标率与散点会自动重算。" />
      </main>
    );
  }

  return (
    <main className="page" data-testid="page-staff">
      <section className="staff-grid">
        <article className="card" data-testid="card-shifts">
          <h2 className="card-title">复核班组达标率（首次复核）</h2>
          <table className="shift-table" data-testid="shift-table">
            <thead>
              <tr>
                <th>复核班组</th>
                <th>名下个案</th>
                <th>已复核</th>
                <th>首次复核达标率</th>
              </tr>
            </thead>
            <tbody>
              {shifts.map((s) => (
                <tr key={s.shift}>
                  <td>{s.shift}</td>
                  <td className="num">{s.cases}</td>
                  <td className="num">{s.reviewed}</td>
                  <td>
                    <div className="rate-cell">
                      <span className="rate-bar">
                        <span
                          className="rate-bar-fill"
                          style={{
                            width: `${s.pass_rate === null ? 0 : s.pass_rate * 100}%`,
                            backgroundColor: PALETTE.accent,
                          }}
                        />
                      </span>
                      <span className="num" data-testid={`shift-rate-${s.shift}`}>
                        {s.pass_rate === null ? '—' : `${(s.pass_rate * 100).toFixed(1)}%`}
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>

        <article className="card" data-testid="card-scatter">
          <h2 className="card-title">
            健康管理师负载 × 依从性均分
            <span className="tag tag-hint">点一次展开最近 10 条，再点一次取消</span>
          </h2>
          <EChart testId="chart-scatter" option={option} height={320} onSeriesClick={onPointClick} />
        </article>

        {selected && (
          <aside className="card drawer" data-testid="staff-drawer">
            <div className="drawer-head">
              <h2 className="card-title">健康管理师 {selected} · 最近 10 条个案</h2>
              <button
                type="button"
                className="drawer-close"
                data-testid="drawer-close"
                onClick={() => setSelected(null)}
              >
                取消选择
              </button>
            </div>
            {recent.length === 0 ? (
              <EmptyState title="该管理师在当前筛选下没有个案" />
            ) : (
              <table className="drawer-table" data-testid="drawer-table">
                <thead>
                  <tr>
                    <th>个案编号</th>
                    <th>指标大类</th>
                    <th>首次复核用时(分钟)</th>
                    <th>依从性分</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((c) => (
                    <tr key={c.check_id} data-testid="drawer-row">
                      <td className="mono">{c.check_id}</td>
                      <td>{c.metric_l1}</td>
                      <td className="num">
                        {c.first_review_minutes === null ? '—' : c.first_review_minutes.toFixed(1)}
                      </td>
                      <td className="num">{c.adherence === null ? '—' : c.adherence}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </aside>
        )}
      </section>
    </main>
  );
}
