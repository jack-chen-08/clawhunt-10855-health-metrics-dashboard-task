// 时间算术（等价实现自己的写法）：全程不构造 Date、不调 toISOString()，
// 用「公历日序号 ↔ 年月日」的整数换算做纯算术，因此结果与运行环境时区无关。

export interface Stamp {
  day: string;
  seconds: number;
}

const DAYS_PER_4Y = 1461;
const EPOCH_SHIFT = 719468;

export function daysFromCivil(y: number, m: number, d: number): number {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const mp = m > 2 ? m - 3 : m + 9;
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - EPOCH_SHIFT;
}

export function civilFromDays(z: number): [number, number, number] {
  const zz = z + EPOCH_SHIFT;
  const era = Math.floor(zz / 146097);
  const doe = zz - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  );
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return [m <= 2 ? y + 1 : y, m, d];
}

const pad2 = (n: number): string => (n < 10 ? `0${n}` : String(n));

export function dayOfDays(z: number): string {
  const [y, m, d] = civilFromDays(z);
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

export function dayOf(input: string): string {
  return input.slice(0, 10);
}

/** 'YYYY-MM-DD HH:MM:SS' / 'YYYY-MM-DDTHH:MM:SSZ' → 挂钟秒（把挂钟当 UTC 算，不做时区解析） */
export function toSeconds(text: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(text);
  if (!m) return Number.NaN;
  return (
    daysFromCivil(Number(m[1]), Number(m[2]), Number(m[3])) * 86400 +
    Number(m[4]) * 3600 +
    Number(m[5]) * 60 +
    Number(m[6])
  );
}

export function fromSeconds(sec: number): string {
  const z = Math.floor(sec / 86400);
  let rest = sec - z * 86400;
  const h = Math.floor(rest / 3600);
  rest -= h * 3600;
  const mi = Math.floor(rest / 60);
  return `${dayOfDays(z)} ${pad2(h)}:${pad2(mi)}:${pad2(rest - mi * 60)}`;
}

export function shiftDayText(day: string, delta: number): string {
  const z = daysFromCivil(Number(day.slice(0, 4)), Number(day.slice(5, 7)), Number(day.slice(8, 10)));
  return dayOfDays(z + delta);
}

export function daysBetween(a: string, b: string): number {
  const za = daysFromCivil(Number(a.slice(0, 4)), Number(a.slice(5, 7)), Number(a.slice(8, 10)));
  const zb = daysFromCivil(Number(b.slice(0, 4)), Number(b.slice(5, 7)), Number(b.slice(8, 10)));
  return zb - za;
}

/** 星期一 = 0，星期日 = 6 */
export function weekdayIndex(day: string): number {
  const z = daysFromCivil(Number(day.slice(0, 4)), Number(day.slice(5, 7)), Number(day.slice(8, 10)));
  // 1970-01-01（z=0）是星期四 → 星期一为基准的偏移 3
  return (((z + 3) % 7) + 7) % 7;
}

export const ONE_DAY = 86400;
export const N4Y = DAYS_PER_4Y;
