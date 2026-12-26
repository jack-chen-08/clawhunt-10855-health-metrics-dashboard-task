// F4 / F5：超时判定口径与队列排序。口径边界用「等于时限」的存量个案来钉。

import { expect, test } from '@playwright/test';
import { dataset, open, rulesMap } from './helpers.ts';
import { applyFilters, resolveWindow } from '../src/agg/filter.ts';
import { buildOverdueQueue, judgeOverdue } from '../src/agg/review.ts';
import { firstReviewMinutes, interveneHours, ruleKey } from '../src/agg/kpi.ts';

const DEFAULT = {
  range: '30d' as const,
  from: null,
  to: null,
  channel: '全部' as const,
  category: '全部' as const,
  severity: '全部' as const,
};

function scope() {
  const ds = dataset();
  const win = resolveWindow(DEFAULT, ds.dataStart, ds.dataEnd);
  return applyFilters(ds.checks, win, DEFAULT);
}

test('F4 超时判定用大于等于：用时等于时限算超时，队列条数等于 >= 口径', async ({ page }) => {
  const checks = scope();
  const rules = rulesMap();

  let ge = 0;
  let strict = 0;
  let exactFirst = 0;
  let exactInt = 0;
  for (const c of checks) {
    const r = rules.get(ruleKey(c.service_line, c.severity));
    if (!r) continue;
    const fm = firstReviewMinutes(c);
    const ih = interveneHours(c);
    if (judgeOverdue(c, r).segment) ge += 1;
    if ((fm !== null && fm > r.first_review_limit_min) || (ih !== null && ih > r.intervene_limit_hour)) strict += 1;
    if (fm !== null && fm === r.first_review_limit_min) exactFirst += 1;
    if (ih !== null && ih === r.intervene_limit_hour) exactInt += 1;
  }

  // 数据集里确实存在「正好等于时限」的个案，否则这条断言没有边界可钉
  expect(exactFirst).toBeGreaterThan(0);
  expect(exactInt).toBeGreaterThan(0);
  // >= 口径比 > 口径多出的，正好是这些等于时限的个案
  expect(ge).toBeGreaterThan(strict);

  await open(page);
  await page.locator('[data-testid="tab-overdue"]').click();
  const rows = page.locator('[data-testid="overdue-row"]');
  expect(await rows.count()).toBe(ge);
  await expect(page.locator('[data-testid="overdue-total-row"]')).toContainText(`${ge}`);

  // 逐行核对：队列里这两类个案必须在场（等于时限 = 超时）
  const queue = buildOverdueQueue(checks, rules);
  const inQueue = new Set(queue.map((q) => q.check_id));
  const boundaryFirst = checks
    .filter((c) => {
      const r = rules.get(ruleKey(c.service_line, c.severity));
      const fm = firstReviewMinutes(c);
      return !!r && fm !== null && fm === r.first_review_limit_min;
    })
    .map((c) => c.check_id);
  for (const id of boundaryFirst) expect(inQueue.has(id)).toBe(true);

  // 页面首屏显示的第一行就是队列按超时用时降序的第一名
  const firstRowId = (await rows.first().locator('td').first().innerText()).trim();
  expect(firstRowId).toBe(queue[0].check_id);
});

test('F5 超时队列排序稳定：超时用时降序、并列按个案编号升序、刷新后顺序不变', async ({ page }) => {
  const checks = scope();
  const rules = rulesMap();
  const queue = buildOverdueQueue(checks, rules);

  // 独立复算：降序 + 并列编号升序，且无重复编号
  expect(new Set(queue.map((q) => q.check_id)).size).toBe(queue.length);
  for (let i = 1; i < queue.length; i += 1) {
    const prev = queue[i - 1];
    const cur = queue[i];
    if (cur.overdue_minutes === prev.overdue_minutes) {
      expect(prev.check_id < cur.check_id).toBe(true);
    } else {
      expect(cur.overdue_minutes).toBeLessThan(prev.overdue_minutes);
    }
  }
  // 并列组确实存在（否则「并列按编号」这条没有落地对象）
  const tieGroups = new Map<string, number>();
  for (const q of queue) {
    const k = q.overdue_minutes.toFixed(6);
    tieGroups.set(k, (tieGroups.get(k) ?? 0) + 1);
  }
  expect([...tieGroups.values()].filter((n) => n > 1).length).toBeGreaterThan(10);

  await open(page);
  await page.locator('[data-testid="tab-overdue"]').click();
  const rows = page.locator('[data-testid="overdue-row"]');
  const shown = await rows.evaluateAll((trs) =>
    trs.slice(0, 200).map((tr) => {
      const tds = tr.querySelectorAll('td');
      return { id: tds[0].textContent!.trim(), overdue: Number(tds[8].textContent!.trim()) };
    }),
  );
  expect(shown.length).toBe(200);

  // 页面顺序 = 复算顺序（前 200 行逐行对齐）
  for (let i = 0; i < shown.length; i += 1) {
    expect(shown[i].id).toBe(queue[i].check_id);
    expect(Math.abs(shown[i].overdue - queue[i].overdue_minutes)).toBeLessThan(0.05);
  }
  // 页面显示值本身也满足降序
  for (let i = 1; i < shown.length; i += 1) expect(shown[i].overdue).toBeLessThanOrEqual(shown[i - 1].overdue);

  // 同样的筛选重开一次（走地址栏参数），前 20 行顺序完全一致：排序不带随机性
  await open(page, '?range=30d#/overdue');
  const again = await rows.evaluateAll((trs) =>
    trs.slice(0, 20).map((tr) => tr.querySelector('td')!.textContent!.trim()),
  );
  expect(again).toEqual(shown.slice(0, 20).map((r) => r.id));
});
