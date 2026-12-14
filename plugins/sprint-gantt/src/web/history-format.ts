import { dayFromYmd, shortLabel } from "../shared/day.js";
import type { ChangeSpan } from "../shared/history.js";

export const time = (iso: string): string =>
  new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export const day = (ymd: string): string => shortLabel(dayFromYmd(ymd));

// "12/1–12/5"; an open end shows as "…", no dates at all as "—".
export const spanText = (s: ChangeSpan | null): string =>
  s ? [s.start, s.end].map((d) => (d ? day(d) : "…")).join("–") : "—";
