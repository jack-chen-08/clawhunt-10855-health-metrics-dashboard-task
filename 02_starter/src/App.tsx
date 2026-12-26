// 应用装配：抓五份 CSV → 清洗一次并内存缓存 → 四组筛选 → 三个页面。
// 首屏只解析一次 CSV；筛选变化只重跑聚合函数，不重读文件。

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { assembleDataset, RawBundle } from './data/clean.ts';
import { Dataset, FilterState, RangeWindow } from './data/types.ts';
import { applyFilters, resolveWindow } from './agg/filter.ts';
import { indexRules } from './agg/kpi.ts';
import { Filters, parseFiltersFromSearch } from './view/Filters.tsx';
import { Overview } from './view/Overview.tsx';
import { Overdue } from './view/Overdue.tsx';
import { Staff } from './view/Staff.tsx';
import { ErrorState, LoadingState } from './view/State.tsx';

const DATA_FILES = ['checks.csv', 'staff.csv', 'check_events.csv', 'review_rules.csv', 'sites.csv'] as const;

/** 一次抓齐五份 CSV（与 02_input/data 同名，构建期由 vite 插件拷进 dist/data） */
export async function fetchRaw(): Promise<RawBundle> {
  const pairs = await Promise.all(
    DATA_FILES.map(async (name) => {
      const res = await fetch(`/data/${name}`);
      if (!res.ok) throw new Error(`读取 ${name} 失败：HTTP ${res.status}`);
      return [name, await res.text()] as const;
    }),
  );
  const bundle: Record<string, string> = {};
  for (const [name, text] of pairs) bundle[name] = text;
  return bundle as unknown as RawBundle;
}

type TabKey = 'overview' | 'overdue' | 'staff';

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'overview', label: '总览' },
  { key: 'overdue', label: '超时队列' },
  { key: 'staff', label: '班次与健康管理师' },
];

declare global {
  interface Window {
    __perf?: { bootMs: number; lastFilterMs: number; datasetRows: number };
  }
}

export function App() {
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<FilterState>(() => parseFiltersFromSearch(window.location.search));
  const [tab, setTab] = useState<TabKey>(() => {
    const h = window.location.hash.replace('#/', '');
    return h === 'overdue' || h === 'staff' ? (h as TabKey) : 'overview';
  });
  const filterStartRef = useRef<number>(0);
  const bootedRef = useRef<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    fetchRaw()
      .then((raw) => {
        if (cancelled) return;
        const ds = assembleDataset(raw);
        setDataset(ds);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const rules = useMemo(() => indexRules(dataset?.rules ?? []), [dataset]);

  const win: RangeWindow = useMemo(
    () => resolveWindow(filters, dataset?.dataStart ?? '2026-08-20', dataset?.dataEnd ?? '2026-11-13'),
    [filters, dataset],
  );

  const checks = useMemo(
    () => (dataset ? applyFilters(dataset.checks, win, filters) : []),
    [dataset, win, filters],
  );

  // 性能埋点：首屏可交互一次；每次筛选变化到重绘完成记一次
  useEffect(() => {
    if (!dataset) return;
    window.__perf = window.__perf ?? { bootMs: 0, lastFilterMs: 0, datasetRows: 0 };
    window.__perf.datasetRows = dataset.checks.length;
    if (!bootedRef.current) {
      bootedRef.current = true;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (window.__perf) window.__perf.bootMs = Math.round(performance.now());
          document.body.setAttribute('data-ready', '1');
        }),
      );
    }
  }, [dataset]);

  useEffect(() => {
    if (!bootedRef.current) return;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (window.__perf && filterStartRef.current > 0) {
          window.__perf.lastFilterMs = Math.round(performance.now() - filterStartRef.current);
        }
      }),
    );
  }, [checks]);

  const onFiltersChange = useCallback((next: FilterState) => {
    filterStartRef.current = performance.now();
    setFilters(next);
  }, []);

  const onTab = useCallback((key: TabKey) => {
    setTab(key);
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/${key}`);
  }, []);

  const tag = useMemo(
    () =>
      [
        win.from ?? '',
        win.to ?? '',
        filters.channel === '全部' ? 'all' : filters.channel,
        filters.category === '全部' ? 'all' : filters.category,
        filters.severity === '全部' ? 'all' : filters.severity,
      ]
        .join('_')
        .replace(/[^\w\u4e00-\u9fa5-]+/g, '-'),
    [win, filters],
  );

  return (
    <div className="app">
      <header className="topbar" data-testid="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <h1 className="brand-title">健康指标 · 复核运营看板</h1>
        </div>
        {dataset && (
          <p className="topbar-meta" data-testid="data-range">
            数据区间 {dataset.dataStart} 至 {dataset.dataEnd} · 个案 {dataset.checks.length.toLocaleString('en-US')} 条 · 现行规则{' '}
            {dataset.rules.length} 条
          </p>
        )}
        <nav className="tabs" data-testid="tabs">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              data-testid={`tab-${t.key}`}
              className={tab === t.key ? 'tab active' : 'tab'}
              onClick={() => onTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      <div className="container">
        <Filters
          filters={filters}
          dataStart={dataset?.dataStart ?? '2026-08-20'}
          dataEnd={dataset?.dataEnd ?? '2026-11-13'}
          onChange={onFiltersChange}
        />

        {error && <ErrorState message={error} />}
        {!error && !dataset && <LoadingState label="正在解析五份 CSV（首次解析后内存缓存）…" />}
        {dataset && tab === 'overview' && (
          <Overview checks={checks} rules={rules} window={win} filters={filters} />
        )}
        {dataset && tab === 'overdue' && <Overdue checks={checks} rules={rules} tag={tag} />}
        {dataset && tab === 'staff' && <Staff checks={checks} staff={dataset.staff} rules={rules} />}
      </div>

      <footer className="foot">
        <span>个案 {checks.length.toLocaleString('en-US')} 条 · 区间 {win.valid ? `${win.from} ~ ${win.to}` : '不可用'}</span>
        <span>数据全部虚拟，仅用于评测</span>
      </footer>
    </div>
  );
}

