import type { ToastApi, TranslateFunction } from "@kaneo/plugin-sdk/web";
import { useMemo } from "react";
import type { MoveChange, ParentChange, Version } from "../shared/history.js";
import { locate } from "./edit.js";
import {
  type RestoreTarget,
  snapshotOf,
  versionParentChanges,
} from "./history-changes.js";
import { allItems, type Model, parentsOf } from "./model.js";
import type { GanttData } from "./use-gantt-data.js";
import type { useHistoryApi, useVersion } from "./use-history-api.js";
import type { usePlanApi } from "./use-plan-api.js";
import type { useTaskWriter } from "./use-task-writer.js";
import type { useTimelineEdit } from "./use-timeline-edit.js";

type Options = {
  data: Pick<GanttData, "canAdmin">;
  live: Model | null;
  whole: Model | null;
  // The saved version shown, if any.
  past: ReturnType<typeof useVersion>;
  showingPast: boolean;
  writeTasks: ReturnType<typeof useTaskWriter>;
  moveParents: (changes: ParentChange[]) => Promise<boolean>;
  historyApi: ReturnType<typeof useHistoryApi>;
  planApi: ReturnType<typeof usePlanApi>;
  moveTo: ReturnType<typeof useTimelineEdit>["moveTo"];
  setPastId: (id: string | null) => void;
  titleOf: (taskId: string, saved: string) => string;
  toast: ToastApi;
  t: TranslateFunction;
};

// Just the dates of a saved task, without its title.
const datesOf = (s: { start: string; end: string }) => ({
  start: s.start,
  end: s.end,
});

// Compares a saved version with today's plan, and puts back what it had:
// dates, parents, moves, or the whole version.
export function useRestore({
  data,
  live,
  whole,
  past,
  showingPast,
  writeTasks,
  moveParents,
  historyApi,
  planApi,
  moveTo,
  setPastId,
  titleOf,
  toast,
  t,
}: Options) {
  // Today's dates of every dated task, to compare versions against.
  const current = useMemo(() => (whole ? snapshotOf(whole) : {}), [whole]);
  const wholeItems = useMemo(() => (whole ? allItems(whole) : []), [whole]);
  const wholeParents = useMemo(
    () => (whole ? parentsOf(whole) : new Map<string, string>()),
    [whole],
  );
  // Tasks of the version shown whose dates differ from today's. Tasks deleted
  // since then cannot be put back.
  const changed = useMemo(() => {
    const targets = new Map<string, RestoreTarget>();
    for (const [id, saved] of Object.entries(past.data?.tasks ?? {})) {
      const now = current[id];
      if (now && (now.start !== saved.start || now.end !== saved.end)) {
        targets.set(id, { id, title: saved.title, to: datesOf(saved) });
      }
    }
    return targets;
  }, [past.data, current]);

  // Puts a task back under the parent it had before a logged move, keeping two
  // task levels and no cycle (a task with sub-tasks stays on top).
  const restoreParent = (change: ParentChange) => {
    const now = wholeParents.get(change.id);
    const to = change.from;
    if (now === to?.id) return;
    if (
      to &&
      (to.id === change.id ||
        !wholeItems.some((i) => i.id === to.id) ||
        [...wholeParents.values()].includes(change.id))
    )
      return;
    void moveParents([
      {
        id: change.id,
        title: change.title,
        from: now ? { id: now, title: titleOf(now, "") } : null,
        to,
      },
    ]);
  };

  const restore = (targets: RestoreTarget[]) => {
    const changes = targets.flatMap(({ id, title, to }) => {
      const from = current[id];
      return from && (from.start !== to.start || from.end !== to.end)
        ? [{ id, title, from: datesOf(from), to }]
        : [];
    });
    return writeTasks("restore", changes);
  };
  // Saves today's plan as a version first, so the restore can be undone.
  const restoreAll = (version: Version, currentWhole: Model) => async () => {
    try {
      await historyApi.saveNamed(
        t("history.beforeRestore", {
          name: version.name ?? version.id.replace("daily-", ""),
        }),
        snapshotOf(currentWhole),
        Object.fromEntries(parentsOf(currentWhole)),
      );
    } catch {
      toast.error(t("error.save"));
      return;
    }
    await restore(
      Object.entries(version.tasks).map(([id, s]) => ({
        id,
        title: s.title,
        to: datesOf(s),
      })),
    );
    const parentMoves = versionParentChanges(version, currentWhole);
    if (parentMoves.length) await moveParents(parentMoves);
    if (await planApi.restorePlan(version.id)) setPastId(null);
  };

  // The entry offers this only for a task on the gantt now.
  const restoreMove = (change: MoveChange) => {
    const at = locate(live as Model, { kind: "item", id: change.id });
    moveTo(
      { kind: at?.kind === "kid" ? "kid" : "item", id: change.id },
      change.from,
    );
  };

  // The version on screen, for the toolbar: its name, how many tasks it would
  // change, putting all of it back, and leaving it.
  const shownVersion = showingPast
    ? {
        name: past.data?.name ?? past.data?.id.replace("daily-", "") ?? "…",
        onRestoreAll:
          data.canAdmin && past.data && whole
            ? restoreAll(past.data, whole)
            : null,
        changes:
          past.data && whole
            ? new Set([
                ...changed.keys(),
                ...versionParentChanges(past.data, whole).map((c) => c.id),
              ]).size
            : 0,
        onLeave: () => setPastId(null),
      }
    : null;

  return {
    // Tasks the left column offers to put back to the version shown.
    restorable: new Set(data.canAdmin ? [...changed.keys()] : []),
    restoreIds: (ids: string[]) =>
      void restore(
        ids.map((id) => changed.get(id)).filter((c) => c !== undefined),
      ),
    restore,
    restoreParent,
    restoreMove,
    shownVersion,
  };
}
