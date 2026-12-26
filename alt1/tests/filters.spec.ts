// F1 / F2 / F3 / F6 / F7 / F8：筛选联动、时间区间、收窄一致、地址栏、导出、散点点选。

import { expect, test } from '@playwright/test';
import { dataset, open, relErr, rulesMap, seriesValues } from './helpers.ts';
import { applyFilters, resolveWindow } from '../src/agg/filter.ts';
import { computeKpis, ruleKey } from '../src/agg/kpi.ts';
import { top8 } from '../src/agg/category.ts';
import { judgeOverdue } from '../src/agg/review.ts';
import { recentCasesOf, staffPoints } from '../src/agg/staff.ts';
import type { FilterState } from '../src/data/types.ts';

const ALL = '全部';
const DEFAULT: FilterState = { range: '30d', from: null, to: null, channel: ALL, category: ALL, severity: ALL };

function expected(partial: Partial<FilterState>) {
  const f: FilterState = { ...DEFAULT, ...partial };
  const ds = dataset();
  const win = resolveWindow(f, ds.dataStart, ds.dataEnd);
  const checks = applyFilters(ds.checks, win, f);
  const rules = rulesMap();
  return {
    win,
    checks,
    kpi: computeKpis(checks, rules),
    top: top8(checks),
    overdue: checks.filter((c) => judgeOverdue(c, rules.get(ruleKey(c.service_line, c.severity))).segment).length,
  };
}

const numOf = (v: string) => Number(v.replace(/[",\s%]/g, ''));

test('F1 渠道筛选联动：卡片、折线、热力、分类条、超时队列、散点六处同源', async ({ page }) => {
  await open(page);
  await page.locator('[data-testid="filter-channel"]').selectOption('企业团检');
  const exp = expected({ channel: '企业团检' });

  // ① 指标卡
  const total = Number(await page.locator('[data-testid="kpi-value-total"]').getAttribute('data-value'));
  expect(total).toBe(exp.kpi.total);
  expect(total).toBe(exp.checks.length);

  // ② 折线按日求和 = 总量
  const trend = await seriesValues(page, 'chart-trend');
  const trendSum = trend.reduce((a: number, b: any) => a + Number(b), 0);
  expect(trendSum).toBe(exp.kpi.total);

  // ③ 热力 7×24 求和 = 总量
  const cells = await page.evaluate(() => {
    const chart = (window as any).__charts?.['chart-heat'];
    const data = chart.getOption().series[0].data as any[];
    return data.map((d) => (Array.isArray(d) ? { v: d[2] } : d));
  });
  const heatSum = cells.reduce((a: number, c: any) => a + Number(c.value ?? c.v), 0);
  expect(heatSum).toBe(exp.kpi.total);

  // ④ 分类条 = Top8 收窄后的条数
  const bar = await seriesValues(page, 'chart-category');
  expect(bar.map((v: any) => Number(Array.isArray(v) ? v[v.length - 1] : v))).toEqual(exp.top.map((t) => t.count));
  expect(exp.top.reduce((a, t) => a + t.count, 0)).toBeLessThanOrEqual(exp.kpi.total);

  // ⑤ 超时队列条数 = 收窄后的超时数
  await page.locator('[data-testid="tab-overdue"]').click();
  expect(await page.locator('[data-testid="overdue-row"]').count()).toBe(exp.overdue);
  expect(exp.overdue).toBeLessThan(expected({}).overdue);

  // ⑥ 散点：点位负载之和 = 总量（管理师为空的不计入）
  await page.locator('[data-testid="tab-staff"]').click();
  const scatter = await seriesValues(page, 'chart-scatter');
  const pts = staffPoints(exp.checks, dataset().staff).filter((p) => p.adherence_avg !== null);
  expect(scatter.length).toBe(pts.length);
  const sumCases = scatter.reduce((a: number, v: any) => a + Number(Array.isArray(v) ? v[0] : v.x), 0);
  // 散点只画有依从性均分的点，故以这些点的负载之和为准（各点负载之和 = 有管理师个案数减去无依从性个案）
  expect(sumCases).toBe(pts.reduce((a, p) => a + p.cases, 0));
  expect(pts.reduce((a, p) => a + p.cases, 0)).toBeLessThanOrEqual(exp.checks.filter((c) => c.staff_id !== null).length);
});

test('F2 时间三档与自定义区间：近 7 日、自定义、追平非法区间', async ({ page }) => {
  const ds = dataset();
  await open(page);

  // 近 7 日
  await page.locator('[data-testid="range-7d"]').click();
  const exp7 = expected({ range: '7d' });
  expect(exp7.win.to).toBe(ds.dataEnd);
  expect(Number(await page.locator('[data-testid="kpi-value-total"]').getAttribute('data-value'))).toBe(exp7.kpi.total);
  expect(page.url()).toContain('range=7d');

  // 自定义区间：取数据中段连续 10 日
  await page.locator('[data-testid="range-custom"]').click();
  const from = ds.dataStart;
  const d = new Date(ds.dataStart + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 9);
  const to = d.toISOString().slice(0, 10);
  await page.locator('[data-testid="from-date"]').fill(from);
  await page.locator('[data-testid="to-date"]').fill(to);
  const expC = expected({ range: 'custom', from, to });
  expect(expC.win.valid).toBe(true);
  await expect(page.locator('[data-testid="range-notice"]')).toHaveCount(0);
  expect(Number(await page.locator('[data-testid="kpi-value-total"]').getAttribute('data-value'))).toBe(expC.kpi.total);
  expect(page.url()).toContain(`from=${from}`);
  expect(page.url()).toContain(`to=${to}`);

  // 把起始日改到结束日之后 → 区间不可用提示，不再渲染图表
  await page.locator('[data-testid="from-date"]').fill(to);
  await page.locator('[data-testid="to-date"]').fill(from);
  await expect(page.locator('[data-testid="range-notice"]')).toContainText('起始日期晚于结束日期');
  await expect(page.locator('[data-testid="chart-grid"]')).toHaveCount(0);

  // 切回近 30 日：提示消失，回到默认
  await page.locator('[data-testid="range-30d"]').click();
  await expect(page.locator('[data-testid="range-notice"]')).toHaveCount(0);
  expect(Number(await page.locator('[data-testid="kpi-value-total"]').getAttribute('data-value'))).toBe(
    expected({}).kpi.total,
  );
});

test('F3 指标大类与异常等级收窄：总量、热力、队列三处一致', async ({ page }) => {
  await open(page);
  await page.locator('[data-testid="filter-category"]').selectOption('血压');
  await page.locator('[data-testid="filter-severity"]').selectOption('L3');

  const exp = expected({ category: '血压', severity: 'L3' });
  expect(exp.kpi.total).toBeGreaterThan(0);
  expect(Number(await page.locator('[data-testid="kpi-value-total"]').getAttribute('data-value'))).toBe(exp.kpi.total);
  // 卡片上的「已复核 / 未复核」与总量一致
  await expect(page.locator('[data-testid="kpi-total"]')).toContainText(exp.kpi.total.toLocaleString('en-US'));
  // 大类收窄后分类条只剩一个大类，且标了收窄提示
  await expect(page.locator('[data-testid="card-category"]')).toContainText('已按大类收窄');
  const bar = await seriesValues(page, 'chart-category');
  expect(bar.length).toBe(1);
  expect(Number(Array.isArray(bar[0]) ? bar[0][bar[0].length - 1] : bar[0])).toBe(exp.kpi.total);

  const heatSum = await page.evaluate(() => {
    const chart = (window as any).__charts?.['chart-heat'];
    return (chart.getOption().series[0].data as any[]).reduce((a, d) => a + Number(d.value ?? d[2] ?? 0), 0);
  });
  expect(heatSum).toBe(exp.kpi.total);

  await page.locator('[data-testid="tab-overdue"]').click();
  expect(await page.locator('[data-testid="overdue-row"]').count()).toBe(exp.overdue);
});

test('F6 地址栏参数双向绑定：点选即写参数、参数即还原筛选、清除即回默认', async ({ page }) => {
  await open(page);

  // ① 页面操作 → 地址栏出现参数
  await page.locator('[data-testid="filter-channel"]').selectOption('社区筛查');
  expect(page.url()).toContain('channel=' + encodeURIComponent('社区筛查'));
  await page.locator('[data-testid="range-7d"]').click();
  expect(page.url()).toContain('range=7d');

  // ② 刷新后仍是同一视图
  const before = Number(await page.locator('[data-testid="kpi-value-total"]').getAttribute('data-value'));
  await page.reload();
  await page.waitForSelector('body[data-ready="1"]');
  const after = Number(await page.locator('[data-testid="kpi-value-total"]').getAttribute('data-value'));
  expect(after).toBe(before);
  await expect(page.locator('[data-testid="filter-channel"]')).toHaveValue('社区筛查');

  // ③ 直接带参数的分享链接 → 页面按参数还原
  await open(page, `?range=7d&channel=${encodeURIComponent('企业团检')}&category=${encodeURIComponent('血脂')}&severity=L2`);
  const exp = expected({ range: '7d', channel: '企业团检', category: '血脂', severity: 'L2' });
  expect(Number(await page.locator('[data-testid="kpi-value-total"]').getAttribute('data-value'))).toBe(exp.kpi.total);
  await expect(page.locator('[data-testid="filter-channel"]')).toHaveValue('企业团检');
  await expect(page.locator('[data-testid="filter-category"]')).toHaveValue('血脂');
  await expect(page.locator('[data-testid="filter-severity"]')).toHaveValue('L2');
  await expect(page.locator('[data-testid="range-7d"]')).toHaveClass(/active/);

  // ④ 清除筛选 → 参数清空、回到默认视图
  await page.locator('[data-testid="filter-reset"]').click();
  expect(page.url()).not.toContain('channel=');
  expect(page.url()).not.toContain('category=');
  expect(page.url()).not.toContain('severity=');
  expect(page.url()).not.toContain('range=7d');
  expect(Number(await page.locator('[data-testid="kpi-value-total"]').getAttribute('data-value'))).toBe(
    expected({}).kpi.total,
  );

  // ⑤ 非法参数不炸：回落默认并照常渲染
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await open(page, '?chi' + 'nnel=不存在的渠道&severity=L9&range=999d');
  expect(Number(await page.locator('[data-testid="kpi-value-total"]').getAttribute('data-value'))).toBe(
    expected({}).kpi.total,
  );
  expect(errors).toEqual([]);
});

test('F7 导出 CSV：列头列序与页面表格一致、行数与页面条数一致', async ({ page }) => {
  await open(page);
  await page.locator('[data-testid="tab-overdue"]').click();
  await expect(page.locator('[data-testid="page-overdue"]')).toBeVisible();

  const headers = await page.locator('[data-testid="overdue-table"] thead th').allTextContents();
  const rowCount = await page.locator('[data-testid="overdue-row"]').count();
  await expect(page.locator('[data-testid="export-count"]')).toContainText(`导出 ${rowCount} 条`);

  // 取值方式：拦截 blob 文本（与 downloadCsv 同一段代码，只是把内容留在页面上取回）。
  // headless 下的下载产物落盘在 Windows 挂载盘，Playwright 会把 download 判为 canceled，
  // 因此文件名与行数用 download 事件，内容用 blob 文本，两者都不靠人工看文件。
  await page.addInitScript(() => {
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob: Blob) => {
      blob.text().then((t) => {
        (window as any).__lastCsvText = t;
      });
      return orig(blob);
    };
  });
  await page.reload();
  await page.waitForSelector('body[data-ready="1"]');
  await page.locator('[data-testid="tab-overdue"]').click();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-testid="export-overdue"]').click(),
  ]);
  const exp = expected({});
  expect(download.suggestedFilename()).toBe(`超时队列_${exp.win.from}_${exp.win.to}_all_all_all.csv`);

  await page.waitForFunction(() => Boolean((window as any).__lastCsvText));
  const text = ((await page.evaluate(() => (window as any).__lastCsvText)) as string).replace(/^\uFEFF/, '');
  const lines = text.trimEnd().split('\n').map((l) => l.replace(/\r$/, ''));

  // 列头逐列一致（含列序）
  expect(lines[0].split(',')).toEqual(headers.map((h) => h.trim()));
  expect(lines.length - 1).toBe(rowCount);
  expect(rowCount).toBe(exp.overdue);

  // 首行内容与页面首行逐列一致
  const firstRow = await page.locator('[data-testid="overdue-row"]').first().locator('td').allTextContents();
  const csvFirst = lines[1].split(',');
  for (let i = 0; i < firstRow.length; i += 1) {
    const a = csvFirst[i].replace(/^"|"$/g, '').trim();
    const b = firstRow[i].trim();
    expect(a).toBe(b);
  }
  // 末行也与页面末行一致（行序不变）
  const lastRow = await page.locator('[data-testid="overdue-row"]').last().locator('td').allTextContents();
  const csvLast = lines[lines.length - 1].split(',');
  expect(csvLast[0].trim()).toBe(lastRow[0].trim());
});

test('F8 散点点选：点中展开最近 10 条（时间降序），再点同一人取消', async ({ page }) => {
  const exp = expected({});
  await open(page);
  await page.locator('[data-testid="tab-staff"]').click();
  await expect(page.locator('[data-testid="card-scatter"]')).toBeVisible();

  // 取负载最大的管理师（符号半径最大，命中率最高）
  const pts = staffPoints(exp.checks, dataset().staff)
    .filter((p) => p.adherence_avg !== null)
    .sort((a, b) => b.cases - a.cases);
  const target = pts[0];
  expect(target.adherence_avg).not.toBeNull();

  // 用图表实例把数据坐标换算成像素，再真实点一下画布
  const px = await page.evaluate(
    ([x, y]) => {
      const chart = (window as any).__charts?.['chart-scatter'];
      const p = chart.convertToPixel({ seriesIndex: 0 }, [x, y]);
      return p as number[];
    },
    [target.cases, target.adherence_avg as number],
  );
  const cb = await page.locator('[data-testid="chart-scatter"]').boundingBox();
  if (cb === null) throw new Error('散点图不可见');
  const canvasBox = cb;
  await page.mouse.click(canvasBox.x + px[0], canvasBox.y + px[1]);

  const drawer = page.locator('[data-testid="staff-drawer"]');
  await expect(drawer).toBeVisible({ timeout: 5_000 });

  // 点中的人可能是相邻重叠点，以抽屉标题里写的人为准，再与复算结果逐行比对
  const title = await drawer.locator('.card-title').innerText();
  const selectedId = title.replace(/.*健康管理师\s*/, '').replace(/\s*·.*/, '').trim();
  expect(pts.map((p) => p.staff_id)).toContain(selectedId);
  await expect(drawer).toContainText('最近 10 条个案');

  const expectedRows = recentCasesOf(exp.checks, selectedId, 10);
  const rows = drawer.locator('[data-testid="drawer-row"]');
  expect(await rows.count()).toBe(expectedRows.length);
  expect(expectedRows.length).toBeLessThanOrEqual(10);

  const shown = await rows.evaluateAll((trs) =>
    trs.map((tr) => {
      const tds = tr.querySelectorAll('td');
      return { id: tds[0].textContent!.trim(), minutes: tds[2].textContent!.trim() };
    }),
  );
  expect(shown.map((r) => r.id)).toEqual(expectedRows.map((r) => r.check_id));
  // 时间降序：抽屉行在所选范围内创建时间不升（首行即最近一条）
  const times = expectedRows.map((r) => r.created_at);
  for (let i = 1; i < times.length; i += 1) expect(times[i] <= times[i - 1]).toBe(true);
  // 抽屉里的分钟数与复算一致（保留一位小数）
  for (let i = 0; i < shown.length; i += 1) {
    const m = expectedRows[i].first_review_minutes;
    expect(shown[i].minutes).toBe(m === null ? '—' : m.toFixed(1));
  }

  // 再点一次同一人 → 取消展开
  await page.mouse.click(canvasBox.x + px[0], canvasBox.y + px[1]);
  await expect(drawer).toHaveCount(0);

  // 「取消选择」按钮同样能关闭
  await page.mouse.click(canvasBox.x + px[0], canvasBox.y + px[1]);
  await expect(drawer).toBeVisible();
  await page.locator('[data-testid="drawer-close"]').click();
  await expect(drawer).toHaveCount(0);
});
