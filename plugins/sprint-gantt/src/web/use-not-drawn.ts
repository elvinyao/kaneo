import { useMemo } from "react";
import type { NotDrawn } from "./history-entry.js";
import { allBars, type Model } from "./model.js";
import type { GanttData } from "./use-gantt-data.js";

// Why a task Kaneo has is not drawn: its filters, or no dates to draw.
export function useNotDrawn(
  data: Pick<GanttData, "allTasks">,
  live: Model | null,
) {
  // Tasks on the gantt now; a move of any other cannot be put back here.
  const drawnIds = useMemo(
    () => new Set(live ? allBars(live).map((b) => b.id) : []),
    [live],
  );
  return (id: string): NotDrawn | null => {
    if (drawnIds.has(id)) return null;
    const task = data.allTasks.find((x) => x.id === id);
    return task?.startDate || task?.dueDate ? "filtered" : "undated";
  };
}
