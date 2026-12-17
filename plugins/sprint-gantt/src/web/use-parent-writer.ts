import {
  useKaneoApi,
  useProjectView,
  useT,
  useToast,
} from "@kaneo/plugin-sdk/web";
import { useQueryClient } from "@tanstack/react-query";
import type { ParentChange } from "../shared/history.js";
import type { Relation } from "./model.js";
import { useHistoryApi } from "./use-history-api.js";
import { kindsKey, relationsKey } from "./use-gantt-data.js";

type Options = {
  relations: readonly Relation[];
  // The 種別 field, and each task's value, so a new sub-task takes its
  // parent's 種別.
  kindFieldId: string | null;
  kinds: ReadonlyMap<string, string>;
};

// Moves tasks under another parent, or out to the top, in Kaneo, then logs
// what moved. Kaneo has no move: the old links go first, then the new one is
// made, so a failure in between leaves a top-level task, never one with two
// parents. The history records where each task really ended up.
export function useParentWriter(projectId: string) {
  const kaneo = useKaneoApi();
  const queryClient = useQueryClient();
  const history = useHistoryApi(projectId);
  const toast = useToast();
  const t = useT();
  const { allTasks } = useProjectView();
  const titleOf = (id: string) =>
    allTasks.find((x) => x.id === id)?.title ?? "";

  return async (changes: ParentChange[], o: Options) => {
    const done: ParentChange[] = [];
    let ok = true;
    for (const move of changes) {
      // Every parent Kaneo has for the task goes, not just the one drawn:
      // the gantt draws a sub-task on its own when its parent is filtered
      // out, has no dates or is a sub-task itself.
      const links = o.relations.filter(
        (r) => r.relationType === "subtask" && r.targetTaskId === move.id,
      );
      const ref = ({ sourceTaskId: id }: Relation) => ({
        id,
        title: move.from && id === move.from.id ? move.from.title : titleOf(id),
      });
      const deleted: Relation[] = [];
      try {
        for (const link of links) {
          await kaneo.delete(`/task-relation/${link.id}`);
          deleted.push(link);
        }
      } catch {
        ok = false;
        // Old data with two parents can lose one before a delete fails.
        const [gone] = deleted;
        if (gone) done.push({ ...move, from: ref(gone), to: null });
        continue;
      }
      // The parent the gantt drew, else the one Kaneo had.
      const was =
        links.find((r) => r.sourceTaskId === move.from?.id) ?? links[0];
      const change: ParentChange = { ...move, from: was ? ref(was) : null };
      if (!change.to) {
        done.push(change);
        continue;
      }
      try {
        await kaneo.post("/task-relation", {
          sourceTaskId: change.to.id,
          targetTaskId: change.id,
          relationType: "subtask",
        });
        done.push(change);
      } catch {
        ok = false;
        if (change.from) done.push({ ...change, to: null });
        continue;
      }
      const kind = o.kinds.get(change.to.id);
      if (o.kindFieldId && kind && kind !== o.kinds.get(change.id)) {
        await kaneo
          .put("/custom-field/value", {
            taskId: change.id,
            fieldId: o.kindFieldId,
            value: kind,
          })
          .catch(() => {
            ok = false;
          });
      }
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: relationsKey(projectId) }),
      queryClient.invalidateQueries({ queryKey: kindsKey(projectId) }),
    ]);
    if (!ok) toast.error(t("error.save"));
    await history
      .logChange("parent", { parents: done })
      .catch(() => toast.error(t("error.history")));
    return ok;
  };
}
