import { useT, useToast, useUpdateTask } from "@kaneo/plugin-sdk/web";
import { dayFromYmd, isoFromDay } from "../shared/day.js";
import type { ChangeReason } from "../shared/history.js";
import type { DatedChange } from "./history-changes.js";
import { useHistoryApi } from "./use-history-api.js";

// Writes task dates to Kaneo, then records what changed in the history.
export function useTaskWriter(projectId: string) {
  const updateTask = useUpdateTask();
  const history = useHistoryApi(projectId);
  const toast = useToast();
  const t = useT();

  return async (
    reason: Exclude<ChangeReason, "dueDate" | "plan">,
    changes: DatedChange[],
  ) => {
    const results = await Promise.allSettled(
      changes.map((c) =>
        updateTask(c.id, {
          startDate: isoFromDay(dayFromYmd(c.to.start)),
          dueDate: isoFromDay(dayFromYmd(c.to.end)),
        }),
      ),
    );
    const saved = changes.filter((_, i) => results[i]?.status === "fulfilled");
    if (saved.length < changes.length) toast.error(t("error.save"));
    await history
      .logChange(reason, { tasks: saved })
      .catch(() => toast.error(t("error.history")));
    return saved.length === changes.length;
  };
}
