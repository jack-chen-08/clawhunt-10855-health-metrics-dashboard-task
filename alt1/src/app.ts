// 应用装配（等价实现）：五份 CSV 一次抓齐 → 清洗缓存 → 四组筛选 → 三个视图。
// 与参考实现的结构差别：无 React（手写字符串模板 + 事件委托）、无 ECharts（plots.ts 手绘 SVG）。

import './style.css';
import { ALL, CHANNELS, CheckRow, Dataset, FilterState, METRIC_L1S, ReviewRule, SEVERITIES } from './data/types.ts';
import { assembleDataset, RawText } from './data/clean.ts';
import { applyFilters, daysInWindow, defaultFilters, resolveWindow } from './agg/filter.ts';
import { computeKpis, indexRules } from './agg/kpi.ts';
import { top8 } from './agg/category.ts';
import { OVERDUE_COLUMNS, buildOverdueQueue, overdueSummary, overdueToMatrix } from './agg/review.ts';
import { recentCasesOf, shiftPassRates, staffPoints } from './agg/staff.ts';
import { dailyCounts, heatMatrix } from './agg/trend.ts';
import { COLORS, drawCategoryBars, drawHeat, drawScatter, drawTrend, resetCharts } from './plots.ts';

type ViewKey = 'overview' | 'overdue' | 'staff';

const DATA_FILES = ['checks.csv', 'staff.csv', 'check_events.csv', 'review_rules.csv', 'sites.csv'];

let ds: Dataset;
let rules: Map<string, ReviewRule>;
let filters: FilterState = defaultFilters();
let view: ViewKey = 'overview';
let picked: string | null = null;

const root = document.getElementById('app') as HTMLElement;

/* ------------------------------ 取数 ------------------------------ */

async function fetchBundle(): Promise<RawText> {
  const bundle: Record<string, string> = {};
  await Promise.all(
    DATA_FILES.map(async (name) => {
      const res = await fetch(`/data/${name}`);
      if (!res.ok) throw new Error(`读取 ${name} 失败：HTTP ${res.status}`);
      bundle[name] = await res.text();
    }),
  );
  return bundle;
}

/* ------------------------------ 地址栏 <-> 状态 ------------------------------ */

function parseFromSearch(search: string): FilterState {
  const q = new URLSearchParams(search);
  const rangeRaw = q.get('range');
  const range = rangeRaw === '7d' || rangeRaw === 'custom' ? rangeRaw : '30d';
  const channel = q.get('channel') ?? ALL;
  const category = q.get('category') ?? ALL;
  const severity = q.get('severity') ?? ALL;
  return {
    range,
    from: q.get('from'),
    to: q.get('to'),
    channel: (CHANNELS as readonly string[]).includes(channel) ? channel : ALL,
    category: (METRIC_L1S as readonly string[]).includes(category) ? category : ALL,
    severity: (SEVERITIES as readonly string[]).includes(severity) ? severity : ALL,
  };
}

function searchOf(f: FilterState): string {
  const q = new URLSearchParams();
  if (f.range !== '30d') q.set('range', f.range);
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

function viewFromHash(): ViewKey {
  const h = window.location.hash.replace(/^#\/?/, '');
  return h === 'overdue' || h === 'staff' ? h : 'overview';
}

function hashOf(v: ViewKey): string {
  return `#/${v}`;
}

function syncUrl(): void {
  const next = `${searchOf(filters)}${hashOf(view)}`;
  const cur = `${window.location.search}${window.location.hash}`;
  if (next !== cur) window.history.replaceState(null, '', `${window.location.pathname}${next}`);
}

/* ------------------------------ 小工具 ------------------------------ */

const num = (v: number): string => v.toLocaleString('en-US');
const pct = (v: number | null): string => (v === null ? '—' : `${(v * 100).toFixed(1)}%`);
const one = (v: number | null): string => (v === null ? '—' : v.toFixed(1));
const escHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function options(values: readonly string[], current: string): string {
  const list = [ALL, ...values];
  return list
    .map((v) => `<option value="${escHtml(v)}"${v === current ? ' selected' : ''}>${escHtml(v)}</option>`)
    .join('');
}

function downloadCsv(filename: string, columns: readonly string[], rows: string[][]): void {
  const quote = (cell: string): string => (/[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell);
  const body = [columns, ...rows].map((r) => r.map(quote).join(',')).join('\n');
  const blob = new Blob([`\uFEFF${body}\n`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ------------------------------ 骨架 ------------------------------ */

function shellHtml(): string {
  const tabs: Array<[ViewKey, string]> = [
    ['overview', '总览'],
    ['overdue', '超时队列'],
    ['staff', '班次与健康管理师'],
  ];
  return `
<header class="topbar" data-testid="topbar">
  <h1 class="brand">健康指标 · 复核运营看板</h1>
  <p class="topbar-meta">数据区间 ${ds.dataStart} 至 ${ds.dataEnd} · 个案 ${num(ds.checks.length)} 条 · 现行规则 ${rules.size} 条</p>
  <nav class="tabs">
    ${tabs
      .map(
        ([key, label]) =>
          `<button type="button" class="tab${view === key ? ' active' : ''}" data-testid="tab-${key}" data-view="${key}">${label}</button>`,
      )
      .join('')}
  </nav>
</header>
<div class="container">
  ${filtersHtml()}
  <div id="page"></div>
</div>
<footer class="foot"><span>个案 ${num(ds.checks.length)} 条 · 区间 ${ds.dataStart} ~ ${ds.dataEnd}</span></footer>`;
}

function filtersHtml(): string {
  const custom =
    filters.range === 'custom'
      ? `<div class="custom-range">
      <input type="date" data-testid="from-date" aria-label="起始日期" value="${filters.from ?? ''}" min="${ds.dataStart}" max="${ds.dataEnd}">
      <span class="dash">至</span>
      <input type="date" data-testid="to-date" aria-label="结束日期" value="${filters.to ?? ''}" min="${ds.dataStart}" max="${ds.dataEnd}">
    </div>`
      : '';
  const seg = (key: string, label: string): string =>
    `<button type="button" data-testid="range-${key}" data-range="${key}" class="${filters.range === key ? 'active' : ''}">${label}</button>`;
  return `
<section class="filters" data-testid="filters">
  <div class="filter-group" data-testid="filter-range">
    <span class="filter-label">时间范围</span>
    <div class="segmented">${seg('7d', '近 7 日')}${seg('30d', '近 30 日')}${seg('custom', '自定义区间')}</div>
    ${custom}
  </div>
  <label class="filter-group">
    <span class="filter-label">渠道</span>
    <select data-testid="filter-channel">${options(CHANNELS, filters.channel)}</select>
  </label>
  <label class="filter-group">
    <span class="filter-label">指标大类</span>
    <select data-testid="filter-category">${options(METRIC_L1S, filters.category)}</select>
  </label>
  <label class="filter-group">
    <span class="filter-label">异常等级</span>
    <select data-testid="filter-severity">${options(SEVERITIES, filters.severity)}</select>
  </label>
  <button type="button" class="filter-reset" data-testid="filter-reset">清除筛选</button>
</section>`;
}

function rangeNoticeHtml(message: string): string {
  return `<div class="notice" data-testid="range-notice">
  <p class="state-title">区间不可用</p>
  <p class="state-hint">${escHtml(message)}</p>
</div>`;
}

function emptyHtml(title: string, hint: string): string {
  return `<div class="state" data-testid="empty-state">
  <p class="state-title">${escHtml(title)}</p>
  <p class="state-hint">${escHtml(hint)}</p>
</div>`;
}

/* ------------------------------ 总览 ------------------------------ */

function paintOverview(page: HTMLElement, checks: CheckRow[], win: ReturnType<typeof resolveWindow>): void {
  if (!win.valid) {
    page.innerHTML = `<main class="page" data-testid="page-overview">${rangeNoticeHtml(win.message ?? '区间不可用')}</main>`;
    return;
  }
  if (checks.length === 0) {
    page.innerHTML = `<main class="page" data-testid="page-overview">${emptyHtml(
      '当前筛选下没有个案',
      '试着放宽时间范围、或把渠道 / 指标大类 / 异常等级改回「全部」。',
    )}</main>`;
    return;
  }

  const k = computeKpis(checks, rules);
  const cards: Array<{ key: string; label: string; value: string; raw: string; note: string }> = [
    { key: 'total', label: '个案总量', value: num(k.total), raw: String(k.total), note: `已复核 ${num(k.reviewed)} · 未复核 ${num(k.unreviewed)}` },
    { key: 'first-review', label: '首次复核达标率', value: pct(k.first_review_pass_rate), raw: String(k.first_review_pass_rate ?? ''), note: `分母 ${num(k.reviewed)} 条已复核` },
    { key: 'intervene', label: '干预达标率', value: pct(k.intervene_pass_rate), raw: String(k.intervene_pass_rate ?? ''), note: `分母 ${num(k.intervened)} 条已干预` },
    { key: 'adherence', label: '依从性均分', value: k.adherence_avg === null ? '—' : k.adherence_avg.toFixed(2), raw: String(k.adherence_avg ?? ''), note: `有效评分 ${num(k.adherence_n)} 条（0 分视为未评）` },
    { key: 'reflag', label: '复查异常率', value: pct(k.reflag_rate), raw: String(k.reflag_rate ?? ''), note: `${k.reflagged} / ${num(k.archived)} 条已归档（按个案去重）` },
  ];

  const narrowed = filters.category !== ALL ? '<span class="tag tag-filter">已按大类收窄</span>' : '';

  page.innerHTML = `
<main class="page" data-testid="page-overview">
  <section class="kpi-row" data-testid="kpi-row">
    ${cards
      .map(
        (c) => `<article class="kpi-card" data-testid="kpi-${c.key}">
      <p class="kpi-label">${c.label}</p>
      <p class="kpi-value" data-testid="kpi-value-${c.key}" data-value="${c.raw}">${c.value}</p>
      <p class="kpi-note">${c.note}</p>
    </article>`,
      )
      .join('')}
  </section>
  <section class="chart-grid" data-testid="chart-grid">
    <article class="card card-trend" data-testid="card-trend">
      <h2 class="card-title">按日个案量</h2>
      <div class="chart-slot" data-slot="trend" style="height:300px"></div>
    </article>
    <article class="card card-category" data-testid="card-category">
      <h2 class="card-title">指标大类 Top 8${narrowed}</h2>
      <div class="chart-slot" data-slot="category" style="height:300px"></div>
    </article>
    <article class="card card-heat" data-testid="card-heat">
      <h2 class="card-title">按小时个案量热力（星期一至星期日）</h2>
      <div class="chart-slot" data-slot="heat" style="height:260px"></div>
    </article>
  </section>
</main>`;

  const slot = (name: string): HTMLElement => page.querySelector(`[data-slot="${name}"]`) as HTMLElement;
  drawTrend(slot('trend'), dailyCounts(checks, win), 300);
  drawCategoryBars(slot('category'), top8(checks), 300);
  drawHeat(slot('heat'), heatMatrix(checks), 260);
}

/* ------------------------------ 超时队列 ------------------------------ */

function paintOverdue(page: HTMLElement, checks: CheckRow[], win: ReturnType<typeof resolveWindow>): void {
  if (!win.valid) {
    page.innerHTML = `<main class="page" data-testid="page-overdue">${rangeNoticeHtml(win.message ?? '区间不可用')}</main>`;
    return;
  }
  if (checks.length === 0) {
    page.innerHTML = `<main class="page" data-testid="page-overdue">${emptyHtml('当前筛选下没有个案', '放宽筛选后，超时队列会自动重算。')}</main>`;
    return;
  }

  const queue = buildOverdueQueue(checks, rules);
  const summary = overdueSummary(checks, rules);
  const matrix = overdueToMatrix(queue);
  const tag = [win.from, win.to, filters.channel, filters.category, filters.severity]
    .map((v) => (v === ALL ? 'all' : v))
    .join('_');

  const tableHtml =
    queue.length === 0
      ? emptyHtml('没有超时个案', '当前筛选范围内，首次复核与干预均在时限内完成。')
      : `<div class="table-wrap" data-testid="overdue-table-wrap">
    <table class="queue-table" data-testid="overdue-table">
      <thead>
        <tr>${OVERDUE_COLUMNS.map((c) => `<th>${c}</th>`).join('')}</tr>
      </thead>
      <tbody>
        ${queue
          .map(
            (r) => `<tr data-testid="overdue-row">
          <td class="mono">${r.check_id}</td>
          <td>${r.channel}</td>
          <td>${r.metric_l1}</td>
          <td><span class="tag" data-testid="severity-tag" style="background-color:${COLORS.severity[r.severity]};color:#FFFFFF">${r.severity}</span></td>
          <td class="mono">${r.created_at}</td>
          <td class="num">${one(r.first_review_minutes)}</td>
          <td class="num">${one(r.intervene_hours)}</td>
          <td><span class="tag" data-testid="segment-tag" style="background-color:${COLORS.segment[r.segment]};color:#FFFFFF">${r.segment}</span></td>
          <td class="num">${r.overdue_minutes.toFixed(1)}</td>
          <td>${r.staff_id ?? '—'}</td>
        </tr>`,
          )
          .join('')}
      </tbody>
      <tfoot>
        <tr data-testid="overdue-total-row">
          <td colspan="8" class="total-label">合计（超时个案）</td>
          <td class="num total-value">${summary.overdue}</td>
          <td>${summary.total} 条范围内</td>
        </tr>
      </tfoot>
    </table>
  </div>`;

  page.innerHTML = `
<main class="page" data-testid="page-overdue">
  <header class="page-head">
    <h2 class="page-title">超时队列
      <span class="page-sub">超时 ${summary.overdue} 条 / 合计 ${summary.total} 条（占比 ${(summary.ratio * 100).toFixed(1)}%）</span>
    </h2>
    <div class="export-bar">
      <span class="export-count" data-testid="export-count">导出 ${matrix.length} 条</span>
      <button type="button" class="export-btn" data-testid="export-overdue">导出当前视图 CSV</button>
    </div>
  </header>
  ${tableHtml}
</main>`;

  const btn = page.querySelector('[data-testid="export-overdue"]') as HTMLButtonElement | null;
  if (btn) btn.addEventListener('click', () => downloadCsv(`超时队列_${tag}.csv`, OVERDUE_COLUMNS, matrix));
}

/* ------------------------------ 班次与管理师 ------------------------------ */

function paintStaff(page: HTMLElement, checks: CheckRow[]): void {
  if (checks.length === 0) {
    page.innerHTML = `<main class="page" data-testid="page-staff">${emptyHtml('当前筛选下没有个案', '放宽筛选后，班组达标率与散点会自动重算。')}</main>`;
    return;
  }
  const shifts = shiftPassRates(checks, ds.staff, rules);
  const pts = staffPoints(checks, ds.staff);
  const recent = picked === null ? [] : recentCasesOf(checks, picked, 10);

  const drawer =
    picked === null
      ? ''
      : `<aside class="card drawer" data-testid="staff-drawer">
      <div class="drawer-head">
        <h2 class="card-title">健康管理师 ${picked} · 最近 10 条个案</h2>
        <button type="button" class="drawer-close" data-testid="drawer-close">取消选择</button>
      </div>
      ${
        recent.length === 0
          ? emptyHtml('该管理师在当前筛选下没有个案', '换个管理师，或放宽筛选。')
          : `<table class="drawer-table" data-testid="drawer-table">
        <thead><tr><th>个案编号</th><th>指标大类</th><th>首次复核用时(分钟)</th><th>依从性分</th></tr></thead>
        <tbody>
          ${recent
            .map(
              (r) => `<tr data-testid="drawer-row">
            <td class="mono">${r.check_id}</td>
            <td>${r.metric_l1}</td>
            <td class="num">${one(r.first_review_minutes)}</td>
            <td class="num">${r.adherence === null ? '—' : r.adherence}</td>
          </tr>`,
            )
            .join('')}
        </tbody>
      </table>`
      }
    </aside>`;

  page.innerHTML = `
<main class="page" data-testid="page-staff">
  <section class="staff-grid">
    <article class="card" data-testid="card-shifts">
      <h2 class="card-title">复核班组达标率（首次复核）</h2>
      <table class="shift-table" data-testid="shift-table">
        <thead><tr><th>复核班组</th><th>名下个案</th><th>已复核</th><th>首次复核达标率</th></tr></thead>
        <tbody>
          ${shifts
            .map(
              (s) => `<tr>
            <td>${s.shift}</td>
            <td class="num">${s.cases}</td>
            <td class="num">${s.reviewed}</td>
            <td><div class="rate-cell">
              <span class="rate-bar"><span class="rate-bar-fill" style="width:${s.pass_rate === null ? 0 : s.pass_rate * 100}%;background-color:${COLORS.accent}"></span></span>
              <span class="num" data-testid="shift-rate-${s.shift}">${s.pass_rate === null ? '—' : `${(s.pass_rate * 100).toFixed(1)}%`}</span>
            </div></td>
          </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </article>
    <article class="card" data-testid="card-scatter">
      <h2 class="card-title">健康管理师负载 × 依从性均分<span class="tag tag-hint">点一次展开最近 10 条，再点一次取消</span></h2>
      <div class="chart-slot" data-slot="scatter" style="height:320px"></div>
    </article>
    ${drawer}
  </section>
</main>`;

  const host = page.querySelector('[data-slot="scatter"]') as HTMLElement;
  drawScatter(
    host,
    pts,
    (id) => {
      picked = picked === id ? null : id;
      repaint();
    },
    320,
  );
  const closeBtn = page.querySelector('[data-testid="drawer-close"]');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      picked = null;
      repaint();
    });
  }
}

/* ------------------------------ 渲染与事件 ------------------------------ */

function repaint(): void {
  // 视图与筛选变了：旧图表实例作废，重新登记
  resetCharts();
  root.innerHTML = shellHtml();

  root.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.view as ViewKey;
      if (next === view) return;
      view = next;
      picked = null;
      syncUrl();
      repaint();
    });
  });

  root.querySelectorAll<HTMLButtonElement>('[data-range]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const range = btn.dataset.range as FilterState['range'];
      if (range === 'custom') {
        const from = filters.from ?? filters.to ?? ds.dataEnd;
        const to = filters.to ?? filters.from ?? ds.dataEnd;
        changeFilters({ ...filters, range: 'custom', from, to });
      } else {
        changeFilters({ ...filters, range, from: null, to: null });
      }
    });
  });

  const bindSelect = (id: string, key: 'channel' | 'category' | 'severity'): void => {
    const el = root.querySelector(`[data-testid="${id}"]`) as HTMLSelectElement | null;
    if (el) el.addEventListener('change', () => changeFilters({ ...filters, [key]: el.value }));
  };
  bindSelect('filter-channel', 'channel');
  bindSelect('filter-category', 'category');
  bindSelect('filter-severity', 'severity');

  const bindDate = (id: string, key: 'from' | 'to'): void => {
    const el = root.querySelector(`[data-testid="${id}"]`) as HTMLInputElement | null;
    if (el) el.addEventListener('change', () => changeFilters({ ...filters, [key]: el.value }));
  };
  bindDate('from-date', 'from');
  bindDate('to-date', 'to');

  const reset = root.querySelector('[data-testid="filter-reset"]');
  if (reset) reset.addEventListener('click', () => changeFilters(defaultFilters()));

  const page = root.querySelector('#page') as HTMLElement;
  const win = resolveWindow(filters, ds.dataStart, ds.dataEnd);
  const checks = applyFilters(ds.checks, win, filters);
  if (view === 'overview') paintOverview(page, checks, win);
  else if (view === 'overdue') paintOverdue(page, checks, win);
  else paintStaff(page, checks);
}

function changeFilters(next: FilterState): void {
  const t0 = performance.now();
  filters = next;
  picked = null;
  syncUrl();
  repaint();
  window.requestAnimationFrame(() => {
    if (window.__perf) window.__perf.lastFilterMs = performance.now() - t0;
  });
}

/* ------------------------------ 启动 ------------------------------ */

async function boot(): Promise<void> {
  const t0 = performance.now();
  window.__perf = { datasetRows: 0, bootMs: 0, lastFilterMs: -1 };
  window.__charts = {};

  const raw = await fetchBundle();
  ds = assembleDataset(raw);
  rules = indexRules(ds.rules);
  window.__perf.datasetRows = ds.checks.length;

  filters = parseFromSearch(window.location.search);
  view = viewFromHash();

  window.addEventListener('hashchange', () => {
    const next = viewFromHash();
    if (next !== view) {
      view = next;
      picked = null;
      repaint();
    }
  });

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => repaint(), 160);
  });

  repaint();
  window.requestAnimationFrame(() => {
    window.__perf!.bootMs = Math.round(performance.now() - t0);
    document.body.dataset.ready = '1';
  });
}

void boot();

// 供命令行探针引用的导出（等价实现不改数据，只读）
export const ALTL_API = { daysInWindow, computeKpis, indexRules };
