// 用例公共件：从 02_input/data 复算数据集（与页面同一条清洗路径）、读基线、开页等待可交互。
// 用例不写死任何数字：所有期望值都从 CSV 复算，或读 kpi_baseline.json。

import fs from 'node:fs';
import path from 'node:path';
import { Page } from '@playwright/test';
import { assembleDataset, RawBundle } from '../src/data/clean.ts';
import { indexRules } from '../src/agg/kpi.ts';
import type { Dataset, ReviewRule } from '../src/data/types.ts';

const ROOT = path.resolve(process.cwd());
const DATA_DIR = path.resolve(ROOT, '..', '02_input', 'data');
const FILES = ['checks.csv', 'staff.csv', 'check_events.csv', 'review_rules.csv', 'sites.csv'] as const;

let cached: Dataset | null = null;

/** 命令行侧的数据集：与浏览器同一条 assembleDataset 路径 */
export function dataset(): Dataset {
  if (cached) return cached;
  const raw: Record<string, string> = {};
  for (const f of FILES) raw[f] = fs.readFileSync(path.join(DATA_DIR, f), 'utf8');
  cached = assembleDataset(raw as unknown as RawBundle);
  return cached;
}

export function rulesMap(): Map<string, ReviewRule> {
  return indexRules(dataset().rules);
}

export function baseline(): any {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'kpi_baseline.json'), 'utf8'));
}

/** 打开页面并等到「首屏可交互」标记（body[data-ready=1]） */
export async function open(page: Page, search = ''): Promise<void> {
  await page.goto(`/${search}`);
  await page.waitForSelector('body[data-ready="1"]', { timeout: 60_000 });
}

export async function readPerf(page: Page): Promise<{ bootMs: number; lastFilterMs: number; datasetRows: number }> {
  return page.evaluate(() => (window as any).__perf);
}

/** 相对误差（百分比） */
export function relErr(actual: number, expected: number): number {
  if (expected === 0) return actual === 0 ? 0 : 100;
  return Math.abs(actual - expected) / Math.abs(expected) * 100;
}

/** 页面上某图表 option 的序列值（从实例读回，供逐点比对） */
export async function seriesValues(page: Page, testId: string): Promise<any[]> {
  return page.evaluate((id) => {
    const chart = (window as any).__charts?.[id];
    if (!chart) return [];
    const option: any = chart.getOption();
    const series = option.series ?? [];
    const out: any[] = [];
    for (const s of series) {
      const data = s.data ?? [];
      for (const d of data) {
        if (d && typeof d === 'object' && 'value' in d) out.push(d.value);
        else out.push(d);
      }
    }
    return out;
  }, testId);
}
