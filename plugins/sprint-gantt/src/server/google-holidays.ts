import type { Holiday } from "../shared/plan.js";

// Google's public "Japanese holidays" calendar. Each event's description
// starts with 祝日 (a national holiday, substitute days included) or 祭日 (an
// observance such as 節分 or 銀行休業日); only 祝日 are days off.
export const GOOGLE_JP_HOLIDAYS =
  "https://calendar.google.com/calendar/ical/ja.japanese%23holiday%40group.v.calendar.google.com/public/basic.ics";

const TIMEOUT_MS = 15_000;

function fields(event: string) {
  const out = new Map<string, string>();
  for (const line of event.split("\n")) {
    // NAME;PARAM=VALUE:value
    const m = /^([A-Z-]+)(?:;[^:]*)?:(.*)$/.exec(line);
    if (m) out.set(String(m[1]), String(m[2]));
  }
  return out;
}

const unescapeText = (text: string) =>
  text.replace(/\\[nN]/g, " ").replace(/\\([,;\\])/g, "$1");

export function parseGoogleHolidays(ics: string): Holiday[] {
  const text = ics.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "");
  const byDate = new Map<string, string>();
  for (const event of text.split("BEGIN:VEVENT").slice(1)) {
    const f = fields(event);
    const day = /^(\d{4})(\d{2})(\d{2})/.exec(f.get("DTSTART") ?? "");
    if (!day || !(f.get("DESCRIPTION") ?? "").startsWith("祝日")) continue;
    const name = unescapeText(f.get("SUMMARY") ?? "").trim();
    byDate.set(`${day[1]}-${day[2]}-${day[3]}`, name.slice(0, 100) || "祝日");
  }
  return [...byDate]
    .map(([date, name]) => ({ date, name }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export async function fetchGoogleHolidays(): Promise<Holiday[]> {
  const r = await fetch(GOOGLE_JP_HOLIDAYS, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!r.ok) throw new Error(`Google Calendar answered ${r.status}`);
  const holidays = parseGoogleHolidays(await r.text());
  if (holidays.length === 0) throw new Error("no holidays in the calendar");
  return holidays;
}
