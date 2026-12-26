// 全站色值唯一的定义处：参考稿（02_input/design/*.png）与页面共用这一组 HEX。
// 视觉条目 V2「强调色与参考稿色值一致」就比这一组值。

export const PALETTE = {
  pageBg: '#FDF8F4',
  cardBg: '#FFFFFF',
  border: '#EFE1D5',
  ink: '#22262E',
  muted: '#7A7468',
  accent: '#E2703A',
  accentSoft: '#F6C9A8',
  good: '#3E9B6C',
  warn: '#D9A02B',
  bad: '#C2453D',
  heatScale: ['#FFF3E6', '#F8D3AE', '#F0A97A', '#E2703A', '#B03A1E'],
  severity: {
    L1: '#C2453D',
    L2: '#E2703A',
    L3: '#D9A02B',
    L4: '#8C9A5B',
  } as Record<string, string>,
  segment: {
    首次复核: '#E2703A',
    干预: '#D9A02B',
    两者: '#C2453D',
  } as Record<string, string>,
};

export const FONT_BODY = 14;
export const FONT_METRIC = 28;
