import { useKaneoApi, useT, useToast } from "@kaneo/plugin-sdk/web";
import { useQueryClient } from "@tanstack/react-query";
import type { ArchiveChange } from "../shared/history.js";
import { useHistoryApi } from "./use-history-api.js";

// Kaneo's status for a task taken off the board; it can be put back.
export const ARCHIVED = "archived";

// Archives one task in Kaneo instead of deleting it, so it can come back:
// Kaneo's delete also drops its comments and attachments for good. The task
// keeps its sub-task links, so its sub-tasks show as top-level tasks until it
// is put back. Both directions are written to history.
export function useArchiveTask(projectId: string) {
  const kaneo = useKaneoApi();
  const queryClient = useQueryClient();
  const toast = useToast();
  const t = useT();
  const history = useHistoryApi(projectId);

  const setStatus = async (
    change: ArchiveChange,
    status: string,
    reason: "archive" | "unarchive",
  ) => {
    try {
      await kaneo.put(`/task/status/${change.id}`, { status });
    } catch {
      toast.error(t(reason === "archive" ? "error.save" : "error.unarchive"));
      return false;
    }
    await queryClient.invalidateQueries({ queryKey: ["tasks", projectId] });
    await history
      .logChange(reason, { archived: [change] })
      .catch(() => toast.error(t("error.history")));
    return true;
  };

  return {
    archive: (change: ArchiveChange) => setStatus(change, ARCHIVED, "archive"),
    unarchive: (change: ArchiveChange) =>
      setStatus(change, change.status, "unarchive"),
  };
}
