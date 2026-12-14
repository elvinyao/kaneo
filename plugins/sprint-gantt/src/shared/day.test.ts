import { describe, expect, it } from "vite-plus/test";
import {
  dayFromIso,
  dayFromYmd,
  isoFromDay,
  partsOf,
  ymdFromDay,
} from "./day.js";

describe("day", () => {
  it("reads Kaneo's local-midnight and UTC-midnight writes as the same Tokyo day", () => {
    const fromUi = dayFromIso("2026-12-14T15:00:00.000Z");
    const fromApi = dayFromIso("2026-12-15T00:00:00.000Z");
    expect(fromUi).toBe(dayFromYmd("2026-12-15"));
    expect(fromApi).toBe(fromUi);
  });

  it("writes Tokyo midnight and reads it back unchanged", () => {
    const day = dayFromYmd("2027-01-04");
    expect(isoFromDay(day)).toBe("2027-01-03T15:00:00.000Z");
    expect(dayFromIso(isoFromDay(day))).toBe(day);
  });

  it("round-trips YYYY-MM-DD and knows the weekday", () => {
    const day = dayFromYmd("2026-12-19");
    expect(ymdFromDay(day)).toBe("2026-12-19");
    expect(partsOf(day).weekday).toBe(6);
  });

  it("returns null for missing or invalid dates", () => {
    expect(dayFromIso(null)).toBeNull();
    expect(dayFromIso("not a date")).toBeNull();
  });
});
