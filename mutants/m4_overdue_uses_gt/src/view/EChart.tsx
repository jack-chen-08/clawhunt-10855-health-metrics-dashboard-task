// ECharts 容器组件：负责 init / setOption / resize / dispose，不含任何业务与聚合逻辑。

import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import type { EChartsOption } from 'echarts';

export interface EChartProps {
  option: EChartsOption;
  height: number;
  onSeriesClick?: (params: any) => void;
  testId?: string;
}

export function EChart({ option, height, onSeriesClick, testId }: EChartProps) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!boxRef.current) return undefined;
    const chart = echarts.init(boxRef.current, undefined, { renderer: 'canvas' });
    chartRef.current = chart;
    // 图表实例登记：供自动化用例换算像素坐标（点击散点），不参与任何业务逻辑
    if (testId) {
      const reg = ((window as any).__charts = (window as any).__charts || {});
      reg[testId] = chart;
    }
    const onResize = () => chart.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (testId) {
        const reg = (window as any).__charts;
        if (reg) delete reg[testId];
      }
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.setOption(option, true);
    chart.off('click');
    if (onSeriesClick) {
      chart.on('click', (params) => onSeriesClick(params));
    }
  }, [option, onSeriesClick]);

  return <div ref={boxRef} data-testid={testId} style={{ width: '100%', height }} />;
}
