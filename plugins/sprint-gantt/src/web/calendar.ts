import { partsOf } from "../shared/day.js";

export type Hide = { weekends: boolean; holidays: boolean };

export type Calendar = {
  holidayName(day: number): string | undefined;
  isWeekend(day: number): boolean;
  // Weekends and holidays: never counted as working days.
  isOff(day: number): boolean;
  // Left out of the date axis by the view's switches.
  isHidden(day: number): boolean;
  // The working day on or after / on or before `day`.
  nextWork(day: number): number;
  previousWork(day: number): number;
  // Working days from `start` to `end`, both included; at least 1, so a task
  // set on a weekend still has a length.
  workdays(start: number, end: number): number;
  // The working day `n` working days after (or before) `day`.
  addWork(day: number, n: number): number;
  // The last day of a task of `n` working days starting on `start`.
  endOf(start: number, n: number): number;
};

export function makeCalendar(
  holidays: ReadonlyMap<number, string>,
  hide: Hide,
): Calendar {
  const isWeekend = (day: number) => {
    const { weekday } = partsOf(day);
    return weekday === 0 || weekday === 6;
  };
  const isOff = (day: number) => isWeekend(day) || holidays.has(day);
  const step = (day: number, by: number) => {
    let current = day;
    while (isOff(current)) current += by;
    return current;
  };
  const addWork = (day: number, n: number) => {
    const by = Math.sign(n);
    let current = day;
    for (let left = Math.abs(n); left > 0;) {
      current += by;
      if (!isOff(current)) left -= 1;
    }
    return current;
  };
  return {
    holidayName: (day) => holidays.get(day),
    isWeekend,
    isOff,
    isHidden: (day) =>
      (hide.weekends && isWeekend(day)) || (hide.holidays && holidays.has(day)),
    nextWork: (day) => step(day, 1),
    previousWork: (day) => step(day, -1),
    workdays(start, end) {
      let count = 0;
      for (let day = start; day <= end; day++) if (!isOff(day)) count++;
      return Math.max(count, 1);
    },
    addWork,
    endOf: (start, n) => addWork(step(start, 1), Math.max(n, 1) - 1),
  };
}
