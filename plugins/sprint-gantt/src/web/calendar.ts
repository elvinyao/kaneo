import { partsOf } from "../shared/day.js";

export type Calendar = {
  holidayName(day: number): string | undefined;
  isOff(day: number): boolean;
  // Move `n` visible days. With hidden non-working days, steps skip them.
  shift(day: number, n: number): number;
};

export function makeCalendar(
  holidays: ReadonlyMap<number, string>,
  hideOffDays: boolean,
): Calendar {
  const isOff = (day: number) => {
    const { weekday } = partsOf(day);
    return weekday === 0 || weekday === 6 || holidays.has(day);
  };
  return {
    holidayName: (day) => holidays.get(day),
    isOff,
    shift(day, n) {
      if (!hideOffDays || n === 0) return day + n;
      const step = Math.sign(n);
      let remaining = n;
      let current = day;
      while (remaining !== 0) {
        current += step;
        if (!isOff(current)) remaining -= step;
      }
      return current;
    },
  };
}
