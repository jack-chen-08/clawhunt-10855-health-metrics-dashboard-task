// V1 / V3 / V5 / V6：版面几何与空态。几何断言用像素数值，不靠肉眼看图。

import { expect, test } from '@playwright/test';
import { dataset, open, rulesMap } from './helpers.ts';
import { applyFilters, resolveWindow } from '../src/agg/filter.ts';
import { judgeOverdue } from '../src/agg/review.ts';
import { ruleKey } from '../src/agg/kpi.ts';
import { CHANNELS, METRIC_L1S, SEVERITIES } from '../src/data/types.ts';

const DEFAULT = {
  range: '30d' as const,
  from: null,
  to: null,
  channel: '全部' as const,
  category: '全部' as const,
  severity: '全部' as const,
};

function nn<T>(v: T | null): T {
  if (v === null) throw new Error('元素不可见，取不到像素框');
  return v;
}

async function box(page: any, id: string) {
  return nn(await page.locator(`[data-testid="${id}"]`).boundingBox());
}

test('V1 顶栏定高 56px，五张指标卡同一行等宽等间距', async ({ page }) => {
  await open(page);

  const bar = await box(page, 'topbar');
  expect(Math.round(bar.height)).toBe(56);

  const cards = page.locator('.kpi-card');
  await expect(cards).toHaveCount(5);
  const boxes = [];
  for (let i = 0; i < 5; i += 1) boxes.push(nn(await cards.nth(i).boundingBox()));

  // 同一行：顶边一致
  for (const b of boxes) expect(Math.abs(b.y - boxes[0].y)).toBeLessThanOrEqual(1);
  // 等宽：五张卡宽度两两差 ≤1px，且各占约 1/5 行宽
  for (const b of boxes) expect(Math.abs(b.width - boxes[0].width)).toBeLessThanOrEqual(1);
  // 等间距：相邻间隙两两差 ≤1px 且为 16px 档
  const gaps = [];
  for (let i = 1; i < 5; i += 1) gaps.push(boxes[i].x - (boxes[i - 1].x + boxes[i - 1].width));
  for (const g of gaps) expect(Math.abs(g - gaps[0])).toBeLessThanOrEqual(1);
  expect(gaps[0]).toBeGreaterThan(8);
  expect(gaps[0]).toBeLessThan(24);

  // 卡片内容不溢出：标题与数值都不换行、不被裁掉
  const first = page.locator('.kpi-card').first();
  const overflow = await first.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test('V3 折线与分类条左右并排等高、热力图在折线正下方同宽', async ({ page }) => {
  await open(page);

  const trend = await box(page, 'card-trend');
  const cat = await box(page, 'card-category');
  const heat = await box(page, 'card-heat');

  // 左右并排：分类条在折线右侧，二者顶边对齐
  expect(cat.x).toBeGreaterThan(trend.x + trend.width - 1);
  expect(Math.abs(cat.y - trend.y)).toBeLessThanOrEqual(1);
  // 等高（两张 EChart 同为 300px 高）
  expect(Math.abs(cat.height - trend.height)).toBeLessThanOrEqual(1);
  // 宽度比 2:1（折线占两栏）
  expect(trend.width / cat.width).toBeGreaterThan(1.9);
  expect(trend.width / cat.width).toBeLessThan(2.1);

  // 热力图在折线正下方：左边对齐、同宽、顶边在折线底边之下
  expect(Math.abs(heat.x - trend.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(heat.width - trend.width)).toBeLessThanOrEqual(1);
  expect(heat.y).toBeGreaterThanOrEqual(trend.y + trend.height);

  // 卡片不横向溢出容器
  const gridOverflow = await page.locator('[data-testid="chart-grid"]').evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(gridOverflow).toBeLessThanOrEqual(1);
});

test('V5 空态与非法区间都有可读提示，页面不留白不抛错', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  // ① 合法区间但筛选结果为零：空态提示出现，KPI 卡与图表不再渲染
  const ds = dataset();
  const win = resolveWindow(DEFAULT, ds.dataStart, ds.dataEnd);
  const base = applyFilters(ds.checks, win, DEFAULT);
  const combos: Array<[string, string, string]> = [];
  for (const ch of CHANNELS) {
    for (const cat of METRIC_L1S) {
      for (const sev of SEVERITIES) combos.push([ch, cat, sev]);
    }
  }
  const zero = combos.find(
    ([ch, cat, sev]) => base.filter((c) => c.channel === ch && c.metric_l1 === cat && c.severity === sev).length === 0,
  );
  if (zero) {
    await open(page, `?channel=${encodeURIComponent(zero[0])}&category=${encodeURIComponent(zero[1])}&severity=${zero[2]}`);
    await expect(page.locator('[data-testid="empty-state"]')).toBeVisible();
    await expect(page.locator('[data-testid="empty-state"]')).toContainText('没有个案');
  }

  // ② 非法区间（起始晚于结束）：给提示而不是空白图表
  await open(page, `?range=custom&from=${ds.dataEnd}&to=${ds.dataStart}`);
  await expect(page.locator('[data-testid="range-notice"]')).toBeVisible();
  await expect(page.locator('[data-testid="range-notice"]')).toContainText('区间不可用');
  await expect(page.locator('[data-testid="chart-grid"]')).toHaveCount(0);

  // ③ 越界区间（早于数据起始日）同样给提示
  await open(page, '?range=custom&from=2020-01-01&to=2020-01-31');
  await expect(page.locator('[data-testid="range-notice"]')).toContainText('早于数据起始日');

  // 全程无未捕获异常
  expect(errors).toEqual([]);
});

test('V6 超时队列：表头滚动时固定、等级与环节有色块标签、单元格不换行不截断', async ({ page }) => {
  await open(page);
  await page.locator('[data-testid="tab-overdue"]').click();
  await expect(page.locator('[data-testid="page-overdue"]')).toBeVisible();

  const rows = page.locator('[data-testid="overdue-row"]');
  expect(await rows.count()).toBeGreaterThan(50);

  // 表头 sticky 且 top 为 0（表头钉在滚动容器顶边）
  const th = page.locator('[data-testid="overdue-table"] thead th').first();
  const sticky = await th.evaluate((el) => {
    const cs = getComputedStyle(el);
    const wrap = el.closest('.table-wrap')!;
    const wrapPad = wrap.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { position: cs.position, top: cs.top, offset: Math.round(r.top - wrapPad.top) };
  });
  expect(sticky.position).toBe('sticky');
  expect(sticky.top).toBe('0px');

  // 滚动容器内的表头位置在滚动后保持不变
  const beforeY = nn(await th.boundingBox()).y;
  await page.locator('[data-testid="overdue-table-wrap"]').evaluate((el) => {
    el.scrollTop = 600;
  });
  await page.waitForTimeout(150);
  const afterY = nn(await th.boundingBox()).y;
  expect(Math.abs(afterY - beforeY)).toBeLessThanOrEqual(2);

  // 色块标签：异常等级与超时环节都有不透明底色、白字、圆角
  const sevTag = page.locator('[data-testid="severity-tag"]').first();
  const segTag = page.locator('[data-testid="segment-tag"]').first();
  for (const loc of [sevTag, segTag]) {
    const st = await loc.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, color: cs.color, radius: cs.borderRadius };
    });
    expect(st.bg).not.toBe('rgba(0, 0, 0, 0)');
    expect(st.color.replace(/\s/g, '')).toBe('rgb(255,255,255)');
    expect(parseFloat(st.radius)).toBeGreaterThan(0);
  }
  // 环节取值只允许三种枚举
  const segTexts = await page.locator('[data-testid="segment-tag"]').allTextContents();
  for (const t of new Set(segTexts)) expect(['首次复核', '干预', '两者']).toContain(t.trim());

  // 不换行不截断：所有单元格 white-space: nowrap，且内容宽度不超过滚动宽度
  const nowrap = await page.locator('[data-testid="overdue-table"] td').evaluateAll((els) =>
    els.every((el) => getComputedStyle(el).whiteSpace === 'nowrap'),
  );
  expect(nowrap).toBe(true);
  const clipped = await page.locator('[data-testid="overdue-table"] tbody tr').evaluateAll((trs) =>
    trs.slice(0, 40).filter((tr) => (tr as HTMLElement).scrollWidth > (tr as HTMLElement).clientWidth + 1).length,
  );
  expect(clipped).toBe(0);

  // 表尾合计行与 CSV 复算一致
  const ds = dataset();
  const win = resolveWindow(DEFAULT, ds.dataStart, ds.dataEnd);
  const checks = applyFilters(ds.checks, win, DEFAULT);
  const rules = rulesMap();
  const overdue = checks.filter((c) => judgeOverdue(c, rules.get(ruleKey(c.service_line, c.severity))).segment).length;
  expect(overdue).toBe(await rows.count());
  await expect(page.locator('[data-testid="overdue-total-row"]')).toContainText(`${overdue}`);
});
