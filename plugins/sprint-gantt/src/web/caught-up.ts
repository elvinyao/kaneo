import { describeChanges, describeParents } from "./history-changes.js";
import type { Frame, Model } from "./model.js";

const sameDates = (a: Frame | undefined, b: Frame) =>
  a?.start === b.start && a.end === b.end;

// Whether Kaneo's data already shows every date and parent a saved drag
// changed. Kaneo
// refetches after each write, so until then the drawn draft must stay, or the
// bars jump back and the next drag starts from the old dates.
export function caughtUp(live: Model, before: Model, after: Model): boolean {
  const stale = new Set(
    [...describeChanges(after, live), ...describeParents(after, live)].map(
      (c) => c.id,
    ),
  );
  const tasks = [
    ...describeChanges(before, after),
    ...describeParents(before, after),
  ].every((c) => !stale.has(c.id));
  const frames = after.frames.every((frame) => {
    const was = before.frames.find((f) => f.id === frame.id);
    const now = live.frames.find((f) => f.id === frame.id);
    return sameDates(was, frame) || sameDates(now, frame);
  });
  return tasks && frames;
}
