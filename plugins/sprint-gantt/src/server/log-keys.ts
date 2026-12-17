import { dayFromYmd, isoFromDay, today, ymdFromDay } from "../shared/day.js";

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

export const tokyoDay = (now = Date.now()) => ymdFromDay(today(now));

// Change entries are keyed `log:{project}:{Tokyo day}:{id}`, and every id
// logged so far starts with the UTC ISO time of the change, so finer
// prefixes select an hour, a minute or a second.
export const logPrefix = (projectId: string, day: string) =>
  `log:${projectId}:${day}:`;

// The 24 UTC hours of a Tokyo day: 15–23h of the UTC day before, then 0–14h.
export function hourPrefixes(dayPrefix: string, day: string): string[] {
  const start = Date.parse(isoFromDay(dayFromYmd(day)));
  return Array.from(
    { length: 24 },
    (_, h) =>
      dayPrefix + new Date(start + h * HOUR_MS).toISOString().slice(0, 13),
  );
}

// The minutes of an hour prefix, or the seconds of a minute prefix.
export const sixtyPrefixes = (prefix: string) =>
  Array.from(
    { length: 60 },
    (_, n) => `${prefix}:${String(n).padStart(2, "0")}`,
  );

// Every minute from `from` to `to`, under the Tokyo day each falls on.
export function minutePrefixes(
  projectId: string,
  from: number,
  to: number,
): string[] {
  const first = Math.floor(from / MINUTE_MS);
  const last = Math.floor(to / MINUTE_MS);
  return Array.from({ length: last - first + 1 }, (_, i) => {
    const ms = (first + i) * MINUTE_MS;
    return (
      logPrefix(projectId, tokyoDay(ms)) +
      new Date(ms).toISOString().slice(0, 16)
    );
  });
}
