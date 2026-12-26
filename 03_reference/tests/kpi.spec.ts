// Q1–Q4：定量断言。期望值全部从 CSV 复算（同一套清洗与聚合），或读 kpi_baseline.json。

import { expect, test } from '@playwright/test';
import { baseline, dataset, open, readPerf, relErr, rulesMap, seriesValues } from './helpers.ts';
import { computeKpis } from '../src/agg/kpi.ts';
import { top8 } from '../src/agg/category.ts';
import { applyFilters, resolveWindow } from '../src/agg/filter.ts';
import { daysInWindow } from '../src/agg/filter.ts';

const defaultFilters = {
  range: '30d' as const,
  from: null,
  to: null,
  channel: '全部' as const,
  category: '全部' as const,
  severity: '全部' as const,
};

test('Q1 五个指标卡数值与 CSV 复算、基线逐项一致（相对误差 ≤0.5%）', async ({ page }) => {
  const ds = dataset();
  const base = baseline();
  const win = resolveWindow(defaultFilters, ds.dataStart, ds.dataEnd);
  const checks = applyFilters(ds.checks, win, defaultFilters);
  const k = computeKpis(checks, rulesMap());

  await open(page);

  // 页面五张卡的 data-value 与复算值逐项比对
  const shown: Record<string, string> = {};
  for (const key of ['total', 'first-review', 'intervene', 'adherence', 'reflag']) {
    shown[key] = (await page.locator(`[data-testid="kpi-value-${key}"]`).getAttribute('data-value')) ?? '';
  }
  expect(Number(shown.total)).toBe(k.total);
  expect(relErr(Number(shown['first-review']), k.first_review_pass_rate as number)).toBeLessThanOrEqual(0.5);
  expect(relErr(Number(shown.intervene), k.intervene_pass_rate as number)).toBeLessThanOrEqual(0.5);
  expect(relErr(Number(shown.adherence), k.adherence_avg as number)).toBeLessThanOrEqual(0.5);
  expect(relErr(Number(shown.reflag), k.reflag_rate as number)).toBeLessThanOrEqual(0.5);

  // 与基线同源：卡片显示文本的数值与基线逐项一致（保留一位小数口径）
  expect(Math.abs(Number(shown.total) - base.kpis.total)).toBe(0);
  expect(relErr(Number(shown['first-review']), base.kpis.first_review_pass_rate)).toBeLessThanOrEqual(0.5);
  expect(relErr(Number(shown.reflag), base.kpis.reflag_rate)).toBeLessThanOrEqual(0.5);

  // 卡片文案里的分母也是同一份数字
  await expect(page.locator('[data-testid="kpi-total"]')).toContainText(k.reviewed.toLocaleString('en-US'));
});

test('Q2 复查异常率按个案去重、分母为归档个案数、以事件表为准', async ({ page }) => {
  const ds = dataset();
  const win = resolveWindow(defaultFilters, ds.dataStart, ds.dataEnd);
  const checks = applyFilters(ds.checks, win, defaultFilters);
  const archived = checks.filter((c) => c.archived_at !== null);
  const reflagged = archived.filter((c) => c.is_reflagged);

  // 分子按个案去重：同一 case 的多条复查异常事件只算一次
  const distinct = new Set(reflagged.map((c) => c.check_id));
  expect(distinct.size).toBe(reflagged.length);

  // 事件表为准：以字段为准会得到不同的数（本数据集 38 条只在事件表里有）
  expect(ds.stats.reflag_event_only).toBeGreaterThan(0);
  expect(ds.stats.reflag_from_events).toBe(ds.stats.reflag_from_field + ds.stats.reflag_event_only);

  await open(page);
  const raw = Number(await page.locator('[data-testid="kpi-value-reflag"]').getAttribute('data-value'));
  expect(relErr(raw, reflagged.length / archived.length)).toBeLessThanOrEqual(0.5);
  await expect(page.locator('[data-testid="kpi-reflag"]')).toContainText(`/ ${archived.length.toLocaleString('en-US')} 条已归档`);
  await expect(page.locator('[data-testid="kpi-reflag"]')).toContainText(`${reflagged.length} /`);
});

test('Q3 指标大类 Top 8 与基线有序一致（名称与条数逐项）', async ({ page }) => {
  const ds = dataset();
  const base = baseline();
  const win = resolveWindow(defaultFilters, ds.dataStart, ds.dataEnd);
  const checks = applyFilters(ds.checks, win, defaultFilters);
  const expected = top8(checks);

  expect(expected.length).toBe(8);
  expect(expected.map((c) => [c.name, c.count])).toEqual(base.top8.map((c: any) => [c.name, c.count]));

  await open(page);
  const values = await seriesValues(page, 'chart-category');
  expect(values.length).toBe(8);
  // 条形图 inverse:true + yAxis 类目与序列同序：名称与条数都按 Top8 降序逐项比对
  const names: string[] = await page.evaluate(() => {
    const chart = (window as any).__charts?.['chart-category'];
    return chart.getOption().yAxis[0].data;
  });
  expect(names).toEqual(expected.map((c) => c.name));
  const counts = values.map((v: any) => (Array.isArray(v) ? v[v.length - 1] : v));
  expect(counts).toEqual(expected.map((c) => c.count));

  // 折线按日与基线逐日一致：日期序列逐位相同，且逐日条数逐位相同
  // （时区未换算会把 44 行归到前一天，只有比逐日条数才抓得住）
  const trend = await seriesValues(page, 'chart-trend');
  expect(trend.length).toBe(base.trend.length);
  expect(daysInWindow(win)).toEqual(base.trend.map((p: any) => p.day));
  const daily = trend.map((v: any) => Number(Array.isArray(v) ? v[v.length - 1] : v));
  expect(daily).toEqual(base.trend.map((p: any) => p.count));
  expect(daily.reduce((a, b) => a + b, 0)).toBe(checks.length);
});

test('Q4 性能预算：首屏可交互 ≤2500ms、筛选到重绘 ≤500ms，且筛选不重读 CSV', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/data/')) requests.push(r.url());
  });

  await open(page);
  const perf = await readPerf(page);
  expect(perf.datasetRows).toBe(dataset().checks.length);
  expect(perf.bootMs).toBeGreaterThan(0);
  expect(perf.bootMs).toBeLessThanOrEqual(2500);

  // 首屏五份 CSV 各取一次
  const firstLoad = requests.length;
  expect(firstLoad).toBe(5);

  // 筛选变化：只重跑聚合，不重发 /data 请求
  await page.evaluate(() => {
    (window as any).__perf.lastFilterMs = -1;
  });
  await page.locator('[data-testid="filter-channel"]').selectOption('企业团检');
  await page.waitForFunction(() => (window as any).__perf.lastFilterMs >= 0, null, { timeout: 15_000 });
  const after = await readPerf(page);
  expect(after.lastFilterMs).toBeGreaterThan(0);
  expect(after.lastFilterMs).toBeLessThanOrEqual(500);
  expect(requests.length).toBe(firstLoad);
});
