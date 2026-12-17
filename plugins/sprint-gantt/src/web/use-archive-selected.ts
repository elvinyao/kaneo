import { useEffect, useState } from "react";
import type { ArchiveChange } from "../shared/history.js";
import { locate } from "./edit.js";
import { keepKids } from "./keep-kids.js";
import { mergeArrangement } from "./merge-arrangement.js";
import { arrangementOf, type Model } from "./model.js";
import type { useArchiveTask } from "./use-archive-task.js";
import type { GanttData } from "./use-gantt-data.js";
import type { usePlanApi } from "./use-plan-api.js";
import type { useTimelineEdit } from "./use-timeline-edit.js";

type Options = {
  data: Pick<GanttData, "allTasks">;
  live: Model | null;
  // Every task Kaneo has, drawn or not.
  known: ReadonlySet<string>;
  editable: boolean;
  edit: Pick<
    ReturnType<typeof useTimelineEdit>,
    "selectedId" | "clearSelection"
  >;
  planApi: ReturnType<typeof usePlanApi>;
  archiver: ReturnType<typeof useArchiveTask>;
};

// Archives the selected task on a second click, and offers it back.
export function useArchiveSelected({
  data,
  live,
  known,
  editable,
  edit,
  planApi,
  archiver,
}: Options) {
  const [confirmArchive, setConfirmArchive] = useState<string | null>(null);
  // The task just archived, offered back until something else is selected.
  const [archived, setArchived] = useState<ArchiveChange | null>(null);

  // A second click archives only while the same task stays selected.
  useEffect(() => setConfirmArchive(null), [edit.selectedId]);

  const selected =
    editable && live && edit.selectedId
      ? locate(live, { kind: "item", id: edit.selectedId })
      : null;
  const selectedBar =
    selected?.kind === "item"
      ? selected.item
      : selected?.kind === "kid"
        ? selected.kid
        : null;
  const selectedKids =
    selected?.kind === "item" ? selected.item.kids.length : 0;
  const confirmingArchive = confirmArchive === edit.selectedId;
  const archive = async (id: string, title: string) => {
    // Only a task on the gantt can be selected, so Kaneo has it.
    const { status } = data.allTasks.find((x) => x.id === id) as {
      status: string;
    };
    const change = { id, title, status };
    const kept = keepKids(live as Model, id);
    const ok =
      (!kept ||
        (await planApi.setArrangement((saved) =>
          mergeArrangement(saved, arrangementOf(live as Model), kept, known),
        ))) &&
      (await archiver.archive(change));
    setConfirmArchive(null);
    if (!ok) return;
    edit.clearSelection();
    setArchived(change);
  };
  const unarchive = (change: ArchiveChange) =>
    void archiver.unarchive(change).then((ok) => {
      if (ok) setArchived(null);
    });

  return {
    archived,
    selected,
    selectedBar,
    selectedKids,
    confirmingArchive,
    setConfirmArchive,
    archive,
    unarchive,
  };
}
