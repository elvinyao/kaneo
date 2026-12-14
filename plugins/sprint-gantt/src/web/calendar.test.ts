import { describe, expect, it } from "vite-plus/test";
import { dayFromYmd as d } from "../shared/day.js";
import { makeCalendar } from "./calendar.js";

const holidays = new Map([[d("2027-01-01"), "元日"]]);

describe("makeCalendar", () => {
  it("names holidays and treats weekends and holidays as off", () => {
    const calendar = makeCalendar(holidays, false);
    expect(calendar.holidayName(d("2027-01-01"))).toBe("元日");
    expect(calendar.holidayName(d("2027-01-04"))).toBeUndefined();
    expect(calendar.isOff(d("2027-01-01"))).toBe(true);
    expect(calendar.isOff(d("2027-01-02"))).toBe(true);
    expect(calendar.isOff(d("2027-01-04"))).toBe(false);
  });

  it("counts calendar days, or only working days when off days are hidden", () => {
    expect(makeCalendar(holidays, false).shift(d("2026-12-31"), 2)).toBe(
      d("2027-01-02"),
    );
    // 12/31 Thu -> 1/4 Mon skips the holiday and the weekend.
    expect(makeCalendar(holidays, true).shift(d("2026-12-31"), 1)).toBe(
      d("2027-01-04"),
    );
    expect(makeCalendar(holidays, true).shift(d("2027-01-04"), -1)).toBe(
      d("2026-12-31"),
    );
    expect(makeCalendar(holidays, true).shift(d("2027-01-04"), 0)).toBe(
      d("2027-01-04"),
    );
  });
});
