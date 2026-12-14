import type { Holiday, HolidaySet } from "../shared/plan.js";

// Two accepted files, told apart by their dates:
// - the Cabinet Office list, Shift_JIS, `YYYY/M/D,名称` → statutory
// - a company list, UTF-8, `YYYY-MM-DD,名称` → company
export function decodeCsv(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("shift_jis").decode(bytes);
  }
}

const pad = (n: string) => n.padStart(2, "0");

export function parseHolidayCsv(
  text: string,
): { set: HolidaySet; holidays: Holiday[] } | null {
  const holidays: Holiday[] = [];
  let slash = 0;
  let dash = 0;
  for (const line of text.replace(/^﻿/, "").split(/\r?\n/)) {
    const [rawDate = "", ...rest] = line.split(",");
    const name = rest.join(",").trim().replace(/^"|"$/g, "");
    const date = rawDate.trim().replace(/^"|"$/g, "");
    const slashed = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(date);
    const dashed = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (slashed) {
      slash += 1;
      const [, y = "", m = "", d = ""] = slashed;
      holidays.push({ date: `${y}-${pad(m)}-${pad(d)}`, name });
    } else if (dashed) {
      dash += 1;
      holidays.push({ date, name });
    }
    // Anything else, such as the header row, is skipped.
  }
  if (holidays.length === 0 || (slash > 0 && dash > 0)) return null;
  return { set: slash > 0 ? "statutory" : "company", holidays };
}
