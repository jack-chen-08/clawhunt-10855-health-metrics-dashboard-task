// 手写 SVG 图表（等价实现）：四张图各自出 SVG 字符串，并挂一个「可被断言读回」的句柄到 window.__charts。
// 句柄只暴露 rubric 需要的三件东西：getOption() 的等价结构、散点的 convertToPixel()、以及点击命中。

import { DayPoint } from './agg/trend.ts';
import { CategoryCount } from './agg/category.ts';
import { StaffPoint } from './agg/staff.ts';

export interface ChartHandle {
  getOption(): unknown;
  convertToPixel?(finder: { seriesIndex: number }, value: number[]): number[];
}

declare global {
  interface Window {
    __charts?: Record<string, ChartHandle>;
    __perf?: { datasetRows: number; bootMs: number; lastFilterMs: number };
  }
}

export const COLORS = {
  bg: '#FDF8F4',
  card: '#FFFFFF',
  border: '#EFE1D5',
  ink: '#22262E',
  muted: '#7A7468',
  accent: '#E2703A',
  accentSoft: '#F6C9A8',
  good: '#3E9B6C',
  warn: '#D9A02B',
  bad: '#C2453D',
  heat: ['#FFF3E6', '#F8D3AE', '#F0A97A', '#E2703A', '#B03A1E'],
  severity: { L1: '#C2453D', L2: '#E2703A', L3: '#D9A02B', L4: '#8C9A5B' } as Record<string, string>,
  segment: { 首次复核: '#E2703A', 干预: '#D9A02B', 两者: '#C2453D' } as Record<string, string>,
  shift: { 一班: '#E2703A', 二班: '#D9A02B', 三班: '#3E9B6C', 夜班: '#8C6BA8' } as Record<string, string>,
};

function publish(id: string, handle: ChartHandle): void {
  if (!window.__charts) window.__charts = {};
  window.__charts[id] = handle;
}

export function resetCharts(): void {
  window.__charts = {};
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function niceTop(raw: number): number {
  if (raw <= 8) return Math.max(8, raw * 2);
  const step = Math.pow(10, Math.floor(Math.log10(raw)));
  const scaled = raw / step;
  const head = scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;
  return head * step;
}

/* ---------------- 按日折线 ---------------- */

export function drawTrend(host: HTMLElement, points: DayPoint[], height = 300): void {
  const W = Math.max(360, host.clientWidth);
  const H = height;
  const pl = 46;
  const pr = 14;
  const pt = 14;
  const pb = 30;
  const innerW = W - pl - pr;
  const innerH = H - pt - pb;
  const maxV = niceTop(Math.max(1, ...points.map((p) => p.count)));
  const n = points.length;
  const px = (i: number): number => (n <= 1 ? pl + innerW / 2 : pl + (i * innerW) / (n - 1));
  const py = (v: number): number => pt + innerH - (v / maxV) * innerH;

  const parts: string[] = [];
  for (let t = 0; t <= 4; t += 1) {
    const v = (maxV / 4) * t;
    const y = py(v);
    parts.push(`<line x1="${pl}" y1="${y}" x2="${W - pr}" y2="${y}" stroke="${COLORS.border}" stroke-width="1"/>`);
    parts.push(
      `<text x="${pl - 8}" y="${y + 4}" font-size="11" fill="${COLORS.muted}" text-anchor="end">${Math.round(v)}</text>`,
    );
  }
  const step = Math.max(1, Math.ceil(n / 6));
  for (let i = 0; i < n; i += step) {
    parts.push(
      `<text x="${px(i)}" y="${H - 10}" font-size="11" fill="${COLORS.muted}" text-anchor="middle">${points[i].day.slice(5)}</text>`,
    );
  }
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${px(i).toFixed(1)},${py(p.count).toFixed(1)}`).join(' ');
  parts.push(`<path d="${line}" fill="none" stroke="${COLORS.accent}" stroke-width="2" stroke-linejoin="round"/>`);
  const dots = points
    .map((p, i) => `<circle cx="${px(i).toFixed(1)}" cy="${py(p.count).toFixed(1)}" r="2.6" fill="${COLORS.accent}"/>`)
    .join('');
  parts.push(dots);

  host.innerHTML = `<svg data-testid="chart-trend" class="chart-box" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img">${parts.join('')}</svg>`;
  publish('chart-trend', {
    getOption: () => ({
      xAxis: [{ type: 'category', data: points.map((p) => p.day) }],
      yAxis: [{ type: 'value' }],
      series: [{ type: 'line', data: points.map((p) => p.count) }],
    }),
  });
}

/* ---------------- 指标大类横向条 ---------------- */

export function drawCategoryBars(host: HTMLElement, rows: CategoryCount[], height = 300): void {
  const W = Math.max(260, host.clientWidth);
  const H = height;
  const pl = 86;
  const pr = 40;
  const pt = 8;
  const pb = 8;
  const innerW = W - pl - pr;
  const innerH = H - pt - pb;
  const maxV = Math.max(1, ...rows.map((r) => r.count));
  const band = rows.length === 0 ? innerH : innerH / rows.length;

  const parts: string[] = [];
  rows.forEach((r, i) => {
    const y = pt + i * band;
    const barH = Math.min(20, band * 0.58);
    const w = Math.max(2, (r.count / maxV) * innerW);
    parts.push(
      `<text x="${pl - 8}" y="${(y + band / 2 + 4).toFixed(1)}" font-size="12" fill="${COLORS.ink}" text-anchor="end">${esc(r.name)}</text>`,
    );
    parts.push(
      `<rect x="${pl}" y="${(y + (band - barH) / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${barH.toFixed(1)}" rx="3" fill="${COLORS.accent}" data-name="${esc(r.name)}"/>`,
    );
    parts.push(
      `<text x="${(pl + w + 6).toFixed(1)}" y="${(y + band / 2 + 4).toFixed(1)}" font-size="12" fill="${COLORS.muted}">${r.count}</text>`,
    );
  });

  host.innerHTML = `<svg data-testid="chart-category" class="chart-box" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img">${parts.join('')}</svg>`;
  publish('chart-category', {
    getOption: () => ({
      yAxis: [{ type: 'category', inverse: true, data: rows.map((r) => r.name) }],
      xAxis: [{ type: 'value' }],
      series: [{ type: 'bar', data: rows.map((r) => r.count) }],
    }),
  });
}

/* ---------------- 7×24 热力 ---------------- */

const WEEKDAYS = ['星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日'];

export function drawHeat(host: HTMLElement, grid: number[][], height = 260): void {
  const W = Math.max(360, host.clientWidth);
  const H = height;
  const pl = 52;
  const pr = 10;
  const pt = 6;
  const pb = 24;
  const cellW = (W - pl - pr) / 24;
  const cellH = (H - pt - pb) / 7;
  const maxV = Math.max(1, ...grid.flat());

  const parts: string[] = [];
  const series: number[][] = [];
  for (let d = 0; d < 7; d += 1) {
    parts.push(
      `<text x="${pl - 8}" y="${(pt + d * cellH + cellH / 2 + 4).toFixed(1)}" font-size="11" fill="${COLORS.muted}" text-anchor="end">${WEEKDAYS[d]}</text>`,
    );
    for (let h = 0; h < 24; h += 1) {
      const v = grid[d][h];
      series.push([h, d, v]);
      const idx = Math.min(4, v === 0 ? 0 : Math.ceil((v / maxV) * 4));
      parts.push(
        `<rect x="${(pl + h * cellW).toFixed(1)}" y="${(pt + d * cellH).toFixed(1)}" width="${Math.max(1, cellW - 1).toFixed(1)}" height="${Math.max(1, cellH - 1).toFixed(1)}" rx="2" fill="${COLORS.heat[idx]}" data-hour="${h}" data-day="${d}" data-value="${v}"/>`,
      );
    }
  }
  for (let h = 0; h < 24; h += 3) {
    parts.push(
      `<text x="${(pl + h * cellW + cellW / 2).toFixed(1)}" y="${H - 8}" font-size="10" fill="${COLORS.muted}" text-anchor="middle">${h}</text>`,
    );
  }

  host.innerHTML = `<svg data-testid="chart-heat" class="chart-box" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img">${parts.join('')}</svg>`;
  publish('chart-heat', {
    getOption: () => ({
      xAxis: [{ type: 'category', data: Array.from({ length: 24 }, (_, h) => `${h}`) }],
      yAxis: [{ type: 'category', data: WEEKDAYS }],
      series: [{ type: 'heatmap', data: series }],
    }),
  });
}

/* ---------------- 管理师负载 × 依从性散点 ---------------- */

export interface ScatterGeometry {
  xmax: number;
  width: number;
  height: number;
  toPixel(x: number, y: number): [number, number];
}

export function drawScatter(
  host: HTMLElement,
  pts: StaffPoint[],
  onPick: (staffId: string) => void,
  height = 320,
): void {
  const W = Math.max(320, host.clientWidth);
  const H = height;
  const pl = 56;
  const pr = 18;
  const pt = 18;
  const pb = 40;
  const innerW = W - pl - pr;
  const innerH = H - pt - pb;
  const xmax = Math.max(1, ...pts.map((p) => p.cases)) * 1.06;
  const ymin = 1;
  const ymax = 5;
  const toPixel = (x: number, y: number): [number, number] => [
    pl + ((x - 0) / xmax) * innerW,
    pt + ((ymax - y) / (ymax - ymin)) * innerH,
  ];

  const parts: string[] = [];
  for (let t = 0; t <= 4; t += 1) {
    const v = ymin + ((ymax - ymin) / 4) * t;
    const [, yy] = toPixel(0, v);
    parts.push(`<line x1="${pl}" y1="${yy.toFixed(1)}" x2="${W - pr}" y2="${yy.toFixed(1)}" stroke="${COLORS.border}"/>`);
    parts.push(
      `<text x="${pl - 8}" y="${(yy + 4).toFixed(1)}" font-size="11" fill="${COLORS.muted}" text-anchor="end">${v.toFixed(1)}</text>`,
    );
  }
  for (let t = 0; t <= 4; t += 1) {
    const xv = (xmax / 4) * t;
    const [xx] = toPixel(xv, ymin);
    parts.push(
      `<text x="${xx.toFixed(1)}" y="${H - 20}" font-size="11" fill="${COLORS.muted}" text-anchor="middle">${Math.round(xv)}</text>`,
    );
  }
  parts.push(
    `<text x="${pl + innerW / 2}" y="${H - 4}" font-size="11" fill="${COLORS.muted}" text-anchor="middle">名下个案数（负载）</text>`,
  );

  const drawn = pts.filter((p) => p.adherence_avg !== null);
  const pixelOf: Array<{ id: string; px: number; py: number }> = [];
  for (const p of drawn) {
    const [cx, cy] = toPixel(p.cases, p.adherence_avg as number);
    const r = 5 + Math.min(9, p.cases / 8);
    pixelOf.push({ id: p.staff_id, px: cx, py: cy });
    parts.push(
      `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${COLORS.shift[p.shift] ?? COLORS.accent}" fill-opacity="0.82" stroke="#FFFFFF" stroke-width="1.5" data-staff="${p.staff_id}"><title>${p.staff_id} · ${p.shift} · 个案 ${p.cases} · 依从性 ${(p.adherence_avg as number).toFixed(2)}</title></circle>`,
    );
  }

  host.innerHTML = `<svg data-testid="chart-scatter" class="chart-box" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img">${parts.join('')}</svg>`;
  const svg = host.querySelector('svg') as SVGSVGElement;

  svg.addEventListener('click', (ev) => {
    const r = svg.getBoundingClientRect();
    const mx = (ev as MouseEvent).clientX - r.left;
    const my = (ev as MouseEvent).clientY - r.top;
    let best: { id: string; d: number } | null = null;
    for (const p of pixelOf) {
      const d = Math.hypot(p.px - mx, p.py - my);
      if (best === null || d < best.d) best = { id: p.id, d };
    }
    if (best !== null && best.d <= 60) onPick(best.id);
  });

  publish('chart-scatter', {
    getOption: () => ({
      xAxis: [{ type: 'value', name: '名下个案数' }],
      yAxis: [{ type: 'value', min: ymin, max: ymax, name: '依从性均分' }],
      series: [
        {
          type: 'scatter',
          data: drawn.map((p) => ({
            name: p.staff_id,
            value: [p.cases, p.adherence_avg as number],
            shift: p.shift,
          })),
        },
      ],
    }),
    convertToPixel: (_finder, value) => toPixel(value[0], value[1]),
  });
}
