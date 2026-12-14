// A "day" is an integer count of calendar days in Asia/Tokyo since 1970-01-01.
// Kaneo stores task dates as timestamps; its own UI writes local midnight
// (15:00Z the day before in Japan) while the API accepts any instant, so every
// read normalises to the Tokyo calendar day and every write uses Tokyo midnight.
const DAY_MS = 86_400_000;
const TOKYO_OFFSET_MS = 9 * 3_600_000;

export function dayFromIso(iso: string | null): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : Math.floor((ms + TOKYO_OFFSET_MS) / DAY_MS);
}

export function isoFromDay(day: number): string {
  return new Date(day * DAY_MS - TOKYO_OFFSET_MS).toISOString();
}

export function dayFromYmd(ymd: string): number {
  const [y = 1970, m = 1, d = 1] = ymd.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

export function ymdFromDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export function partsOf(day: number) {
  const date = new Date(day * DAY_MS);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    date: date.getUTCDate(),
    weekday: date.getUTCDay(),
  };
}

export function today(now = Date.now()): number {
  return Math.floor((now + TOKYO_OFFSET_MS) / DAY_MS);
}

export function shortLabel(day: number): string {
  const p = partsOf(day);
  return `${p.month}/${p.date}`;
}
