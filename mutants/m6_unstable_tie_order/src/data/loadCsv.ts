// 手写 CSV 解析器（不引第三方解析库）：处理引号转义、CRLF、末尾空行、空值。
// 另提供浏览器端的 loadDataset：fetch 五份 CSV 并交给 clean.ts 清洗。

export interface ParsedCsv {
  header: string[];
  rows: string[][];
}

export function parseCsv(text: string): ParsedCsv {
  const src = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;

  const pushField = () => {
    row.push(field);
    field = '';
  };
  const pushRow = () => {
    pushField();
    // 丢弃完全空的一行（文件末尾换行产生）
    if (!(row.length === 1 && row[0] === '')) rows.push(row);
    row = [];
  };

  while (i < src.length) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === ',') {
      pushField();
      i += 1;
      continue;
    }
    if (ch === '\r') {
      i += 1;
      continue;
    }
    if (ch === '\n') {
      pushRow();
      i += 1;
      continue;
    }
    field += ch;
    i += 1;
  }
  if (field.length > 0 || row.length > 0) pushRow();

  const header = rows.shift() ?? [];
  return { header, rows };
}

export function toRecords(parsed: ParsedCsv): Record<string, string>[] {
  return parsed.rows.map((r) => {
    const rec: Record<string, string> = {};
    parsed.header.forEach((h, idx) => {
      rec[h] = r[idx] ?? '';
    });
    return rec;
  });
}

export const DATA_FILES = [
  'checks.csv',
  'staff.csv',
  'check_events.csv',
  'review_rules.csv',
  'sites.csv',
] as const;

/** 浏览器端入口：读五份 CSV 原文（不解析） */
export async function fetchRawCsv(baseUrl = './'): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const name of DATA_FILES) {
    const res = await fetch(`${baseUrl}${name}`);
    if (!res.ok) throw new Error(`读取 ${name} 失败：HTTP ${res.status}`);
    out[name] = await res.text();
  }
  return out;
}
