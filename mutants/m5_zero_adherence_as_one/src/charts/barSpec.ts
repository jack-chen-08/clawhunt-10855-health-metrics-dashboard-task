// 分类条形图 option：吃聚合层 Top 8 有序数组（已按条数降序、并列按名称升序），只负责画出来。

import type { EChartsOption } from 'echarts';
import type { CategoryCount } from '../agg/category.ts';
import { PALETTE } from './palette.ts';

export function barSpec(items: CategoryCount[]): EChartsOption {
  // 条形图自上而下与数组同序：倒序喂给 yAxis + inverse
  const ordered = [...items];
  return {
    animation: false,
    grid: { left: 84, right: 40, top: 16, bottom: 28 },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      valueFormatter: (v: unknown) => `${v} 条`,
    },
    xAxis: {
      type: 'value',
      axisLabel: { color: PALETTE.muted, fontSize: 12 },
      splitLine: { lineStyle: { color: PALETTE.border } },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: ordered.map((d) => d.name),
      axisLabel: { color: PALETTE.ink, fontSize: 13 },
      axisLine: { lineStyle: { color: PALETTE.border } },
      axisTick: { show: false },
    },
    series: [
      {
        name: '指标大类',
        type: 'bar',
        barMaxWidth: 18,
        data: ordered.map((d) => d.count),
        itemStyle: { color: PALETTE.accentSoft, borderColor: PALETTE.accent, borderWidth: 1 },
        label: { show: true, position: 'right', color: PALETTE.ink, fontSize: 12 },
      },
    ],
  };
}
