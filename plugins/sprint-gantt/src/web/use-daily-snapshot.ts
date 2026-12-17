import { useEffect, useRef } from "react";
import { snapshotOf } from "./history-changes.js";
import { type Model, parentsOf } from "./model.js";
import type { GanttData } from "./use-gantt-data.js";
import type { useHistoryApi } from "./use-history-api.js";

// One snapshot a day, sent by whichever editor opens the gantt first.
export function useDailySnapshot(
  whole: Model | null,
  data: Pick<GanttData, "canEdit" | "isLoading">,
  historyApi: ReturnType<typeof useHistoryApi>,
) {
  const snapshotSent = useRef(false);
  useEffect(() => {
    if (!whole || !data.canEdit || data.isLoading || snapshotSent.current)
      return;
    snapshotSent.current = true;
    void historyApi
      .saveDaily(snapshotOf(whole), Object.fromEntries(parentsOf(whole)))
      .catch(() => undefined);
  }, [whole, data.canEdit, data.isLoading, historyApi]);
}
