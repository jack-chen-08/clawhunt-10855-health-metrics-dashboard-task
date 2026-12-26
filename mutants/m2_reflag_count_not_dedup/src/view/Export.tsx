// 当前视图导出 CSV：列头、列序与页面表格完全一致（同一份 columns 常量），行数与页面显示条数一致。

export interface ExportProps {
  filename: string;
  columns: readonly string[];
  rows: string[][];
  testId?: string;
  label?: string;
}

function escapeCell(v: string): string {
  if (/[",\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

export function toCsvText(columns: readonly string[], rows: string[][]): string {
  const lines = [columns.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))];
  return lines.join('\r\n') + '\r\n';
}

export function downloadCsv(filename: string, columns: readonly string[], rows: string[][]): string {
  const text = toCsvText(columns, rows);
  // BOM：Excel 直接打开不乱码
  const blob = new Blob(['\uFEFF' + text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return text;
}

export function Export({ filename, columns, rows, testId = 'export-csv', label = '导出当前视图 CSV' }: ExportProps) {
  return (
    <div className="export">
      <button
        type="button"
        data-testid={testId}
        className="export-btn"
        disabled={rows.length === 0}
        onClick={() => downloadCsv(filename, columns, rows)}
      >
        {label}
      </button>
      <span className="export-count" data-testid="export-count">
        导出 {rows.length} 条
      </span>
    </div>
  );
}
