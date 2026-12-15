import { describe, expect, it } from "vite-plus/test";
import { dayFromYmd as d } from "../shared/day.js";
import { makeCalendar } from "./calendar.js";

const holidays = new Map([[d("2027-01-01"), "元日"]]);
const show = { weekends: false, holidays: false };
const calendar = makeCalendar(holidays, show);

describe("makeCalendar", () => {
  it("names holidays and treats weekends and holidays as off", () => {
    expect(calendar.holidayName(d("2027-01-01"))).toBe("元日");
    expect(calendar.holidayName(d("2027-01-04"))).toBeUndefined();
    expect(calendar.isOff(d("2027-01-01"))).toBe(true);
    expect(calendar.isOff(d("2027-01-02"))).toBe(true);
    expect(calendar.isWeekend(d("2027-01-01"))).toBe(false);
    expect(calendar.isOff(d("2027-01-04"))).toBe(false);
  });

  it("hides weekends and holidays separately", () => {
    expect(calendar.isHidden(d("2027-01-02"))).toBe(false);
    const weekends = makeCalendar(holidays, { ...show, weekends: true });
    expect(weekends.isHidden(d("2027-01-02"))).toBe(true);
    expect(weekends.isHidden(d("2027-01-01"))).toBe(false);
    const days = makeCalendar(holidays, { ...show, holidays: true });
    expect(days.isHidden(d("2027-01-01"))).toBe(true);
    expect(days.isHidden(d("2027-01-02"))).toBe(false);
  });

  it("finds the working day on or next to a day", () => {
    expect(calendar.nextWork(d("2027-01-01"))).toBe(d("2027-01-04"));
    expect(calendar.previousWork(d("2027-01-03"))).toBe(d("2026-12-31"));
    expect(calendar.nextWork(d("2027-01-05"))).toBe(d("2027-01-05"));
  });

  it("counts working days whatever is shown, and at least one", () => {
    // 12/31 Thu, then 1/4 Mon to 1/5 Tue: the holiday and weekend between.
    expect(calendar.workdays(d("2026-12-31"), d("2027-01-05"))).toBe(3);
    expect(calendar.workdays(d("2027-01-02"), d("2027-01-03"))).toBe(1);
  });

  it("steps whole working days forward and back", () => {
    expect(calendar.addWork(d("2026-12-31"), 1)).toBe(d("2027-01-04"));
    expect(calendar.addWork(d("2027-01-04"), -1)).toBe(d("2026-12-31"));
    expect(calendar.addWork(d("2027-01-04"), 0)).toBe(d("2027-01-04"));
  });

  it("ends a task of n working days, starting on the next working day", () => {
    expect(calendar.endOf(d("2026-12-31"), 3)).toBe(d("2027-01-05"));
    expect(calendar.endOf(d("2027-01-02"), 1)).toBe(d("2027-01-04"));
    expect(calendar.endOf(d("2027-01-04"), 0)).toBe(d("2027-01-04"));
  });
});
