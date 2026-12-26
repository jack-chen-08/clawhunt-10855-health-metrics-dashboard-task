// 空态与非法输入提示：任何零结果或区间不合法都落到这里，页面不留空白、不抛错。

import { PALETTE } from '../charts/palette.ts';

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="state state-empty" data-testid="empty-state" role="status">
      <p className="state-title">{title}</p>
      {hint && <p className="state-hint">{hint}</p>}
    </div>
  );
}

export function RangeNotice({ message }: { message: string }) {
  return (
    <div className="state state-warn" data-testid="range-notice" role="alert">
      <p className="state-title">区间不可用</p>
      <p className="state-hint">{message}</p>
    </div>
  );
}

export function LoadingState({ label }: { label: string }) {
  return (
    <div className="state state-loading" data-testid="loading-state" role="status">
      <p className="state-title">{label}</p>
    </div>
  );
}

export function ErrorState({ message }: { message: string }) {
  return (
    <div
      className="state state-error"
      data-testid="error-state"
      role="alert"
      style={{ borderColor: PALETTE.bad }}
    >
      <p className="state-title">数据加载失败</p>
      <p className="state-hint">{message}</p>
    </div>
  );
}
