import { useT, useToast, useUpdateTask } from "@kaneo/plugin-sdk/web";
import { dayFromYmd, isoFromDay } from "../shared/day.js";
import type { ChangeReason, TaskChange } from "../shared/history.js";
import { useHistoryApi } from "./use-history-api.js";

// Writes task dates to Kaneo, then records what changed in the history.
export function useTaskWriter(projectId: string) {
  const updateTask = useUpdateTask();
  const history = useHistoryApi(projectId);
  const toast = useToast();
  const t = useT();

  return async (
    reason: Exclude<ChangeReason, "dueDate" | "plan">,
    changes: TaskChange[],
  ) => {
    const writes = changes.filter((c) => c.to?.start && c.to.end);
    const results = await Promise.allSettled(
      writes.map((c) =>
        updateTask(c.id, {
          startDate: isoFromDay(dayFromYmd(c.to?.start ?? "")),
          dueDate: isoFromDay(dayFromYmd(c.to?.end ?? "")),
        }),
      ),
    );
    const saved = writes.filter((_, i) => results[i]?.status === "fulfilled");
    if (saved.length < writes.length) toast.error(t("error.save"));
    await history
      .logChange(reason, saved)
      .catch(() => toast.error(t("error.history")));
    return saved.length === writes.length;
  };
}
