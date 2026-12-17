import type { ToastApi, TranslateFunction } from "@kaneo/plugin-sdk/web";
import { ymdFromDay } from "../shared/day.js";
import type { ParentChange } from "../shared/history.js";
import { placeOf, type Target } from "./edit.js";
import { describeChanges, describeParents } from "./history-changes.js";
import { mergeArrangement } from "./merge-arrangement.js";
import { arrangementOf, type Model } from "./model.js";
import type { useHistoryApi } from "./use-history-api.js";
import type { usePlanApi } from "./use-plan-api.js";
import type { useTaskWriter } from "./use-task-writer.js";

type Deps = {
  writeTasks: ReturnType<typeof useTaskWriter>;
  moveParents: (changes: ParentChange[]) => Promise<boolean>;
  historyApi: ReturnType<typeof useHistoryApi>;
  planApi: ReturnType<typeof usePlanApi>;
  // Every task Kaneo has, drawn or not.
  known: ReadonlySet<string>;
  titleOf: (taskId: string, saved: string) => string;
  toast: ToastApi;
  t: TranslateFunction;
};

const span = (b: { start: number; end: number }) => ({
  start: ymdFromDay(b.start),
  end: ymdFromDay(b.end),
});
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

// Saves a drag on the timeline: task dates, parent changes, the move in
// history, Sprint dates and the arrangement. Resolves to whether every
// write went through.
export const makeSaveEdit =
  ({
    writeTasks,
    moveParents,
    historyApi,
    planApi,
    known,
    titleOf,
    toast,
    t,
  }: Deps) =>
  async (before: Model, after: Model, target: Target) => {
    const dated = describeChanges(before, after);
    const writes: Promise<boolean>[] = dated.length
      ? [writeTasks("drag", dated)]
      : [];
    const moved = describeParents(before, after);
    if (moved.length) writes.push(moveParents(moved));
    // The task moved to another row, lane or Sprint, named in history so it
    // can be put back; a parent change already says where it went.
    const from = placeOf(before, target.id);
    const to = placeOf(after, target.id);
    if (from && to && !same(from, to) && !moved.some((m) => m.id === target.id))
      void historyApi
        .logChange("move", {
          moved: [{ id: target.id, title: titleOf(target.id, ""), from, to }],
        })
        .catch(() => toast.error(t("error.history")));
    for (const frame of after.frames) {
      const old = before.frames.find((f) => f.id === frame.id);
      if (old && (old.start !== frame.start || old.end !== frame.end)) {
        writes.push(
          planApi.updateSprint(frame.id, { name: frame.name, ...span(frame) }),
        );
      }
    }
    const was = arrangementOf(before);
    const arrangement = arrangementOf(after);
    if (!same(was, arrangement))
      writes.push(
        planApi.setArrangement((saved) =>
          mergeArrangement(saved, was, arrangement, known),
        ),
      );
    return (await Promise.all(writes)).every(Boolean);
  };
