// 折线图 option：只吃聚合层的按日条数数组，吐 ECharts option，不含业务逻辑。

import type { EChartsOption } from 'echarts';
import type { DayPoint } from '../agg/trend.ts';
import { PALETTE } from './palette.ts';

export function lineSpec(points: DayPoint[]): EChartsOption {
  return {
    animation: false,
    grid: { left: 48, right: 16, top: 28, bottom: 40 },
    tooltip: {
      trigger: 'axis',
      valueFormatter: (v: unknown) => `${v} 条`,
    },
    xAxis: {
      type: 'category',
      data: points.map((p) => p.day.slice(5)),
      axisLabel: { color: PALETTE.muted, fontSize: 12 },
      axisLine: { lineStyle: { color: PALETTE.border } },
    },
    yAxis: {
      type: 'value',
      axisLabel: { color: PALETTE.muted, fontSize: 12 },
      splitLine: { lineStyle: { color: PALETTE.border } },
    },
    series: [
      {
        name: '按日个案量',
        type: 'line',
        smooth: false,
        symbol: 'circle',
        symbolSize: 6,
        data: points.map((p) => p.count),
        lineStyle: { color: PALETTE.accent, width: 2 },
        itemStyle: { color: PALETTE.accent },
        areaStyle: { color: PALETTE.accentSoft, opacity: 0.35 },
      },
    ],
  };
}
