// 散点 option：横轴负载（名下个案数）、纵轴依从性均分，点可点选（点中后由视图层展开最近 10 条）。

import type { EChartsOption } from 'echarts';
import type { StaffPoint } from '../agg/staff.ts';
import { PALETTE } from './palette.ts';

export function scatterSpec(points: StaffPoint[]): EChartsOption {
  const usable = points.filter((p) => p.adherence_avg !== null);
  return {
    animation: false,
    grid: { left: 56, right: 24, top: 24, bottom: 44 },
    tooltip: {
      formatter: (p: any) => {
        const d = p.data as { name: string; value: [number, number]; shift: string };
        return `${d.name}（${d.shift}）<br/>负载 ${d.value[0]} 条<br/>依从性均分 ${d.value[1].toFixed(2)}`;
      },
    },
    xAxis: {
      type: 'value',
      name: '负载（条）',
      nameTextStyle: { color: PALETTE.muted, fontSize: 12 },
      axisLabel: { color: PALETTE.muted, fontSize: 12 },
      splitLine: { lineStyle: { color: PALETTE.border } },
    },
    yAxis: {
      type: 'value',
      name: '依从性均分',
      min: 1,
      max: 5,
      nameTextStyle: { color: PALETTE.muted, fontSize: 12 },
      axisLabel: { color: PALETTE.muted, fontSize: 12 },
      splitLine: { lineStyle: { color: PALETTE.border } },
    },
    series: [
      {
        name: '健康管理师',
        type: 'scatter',
        symbolSize: (val: any) => Math.max(10, Math.min(34, 8 + Number(val[0]) * 0.9)),
        data: usable.map((p) => ({
          name: p.staff_id,
          shift: p.shift,
          value: [p.cases, Number(p.adherence_avg)],
          itemStyle: {
            color: p.active ? PALETTE.accent : PALETTE.muted,
            opacity: p.active ? 0.85 : 0.45,
            borderColor: PALETTE.cardBg,
            borderWidth: 1,
          },
        })),
      },
    ],
  };
}
