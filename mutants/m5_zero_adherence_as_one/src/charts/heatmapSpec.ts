// 热力图 option：吃 7×24 矩阵（星期 0 = 星期一）与热力色阶，悬浮提示给条数与占比。

import type { EChartsOption } from 'echarts';
import { WEEKDAY_LABELS } from '../agg/trend.ts';
import { PALETTE } from './palette.ts';

export function heatmapSpec(matrix: number[][]): EChartsOption {
  const total = matrix.reduce((a, row) => a + row.reduce((x, y) => x + y, 0), 0);
  const data: Array<[number, number, number]> = [];
  for (let w = 0; w < 7; w += 1) {
    for (let h = 0; h < 24; h += 1) data.push([h, w, matrix[w][h]]);
  }
  const max = matrix.reduce((m, row) => Math.max(m, ...row), 0);
  return {
    animation: false,
    grid: { left: 64, right: 24, top: 12, bottom: 44 },
    tooltip: {
      position: 'top',
      formatter: (p: any) => {
        const [h, w, v] = p.value as [number, number, number];
        const share = total === 0 ? 0 : (v / total) * 100;
        return `${WEEKDAY_LABELS[w]} ${String(h).padStart(2, '0')} 时<br/>${v} 条 · ${share.toFixed(1)}%`;
      },
    },
    xAxis: {
      type: 'category',
      data: Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0')),
      splitArea: { show: true },
      axisLabel: { color: PALETTE.muted, fontSize: 11 },
      axisLine: { lineStyle: { color: PALETTE.border } },
    },
    yAxis: {
      type: 'category',
      data: WEEKDAY_LABELS,
      splitArea: { show: true },
      axisLabel: { color: PALETTE.muted, fontSize: 12 },
      axisLine: { lineStyle: { color: PALETTE.border } },
    },
    visualMap: {
      min: 0,
      max: Math.max(1, max),
      calculable: false,
      orient: 'horizontal',
      left: 'center',
      bottom: 0,
      itemHeight: 90,
      textStyle: { color: PALETTE.muted, fontSize: 11 },
      inRange: { color: PALETTE.heatScale },
    },
    series: [
      {
        name: '按小时个案量',
        type: 'heatmap',
        data,
        emphasis: { itemStyle: { borderColor: PALETTE.ink, borderWidth: 1 } },
        progressive: 0,
      },
    ],
  };
}
