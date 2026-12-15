import { useKaneoApi, useT, useToast } from "@kaneo/plugin-sdk/web";
import { useQueryClient } from "@tanstack/react-query";
import { kindsKey, relationsKey } from "./use-gantt-data.js";

// Deletes one task in Kaneo. Kaneo removes only the task and its relation
// links, leaving any sub-tasks as top-level tasks.
export function useDeleteTask(projectId: string) {
  const kaneo = useKaneoApi();
  const queryClient = useQueryClient();
  const toast = useToast();
  const t = useT();

  return async (taskId: string): Promise<boolean> => {
    try {
      await kaneo.delete(`/task/${taskId}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: relationsKey(projectId) }),
        queryClient.invalidateQueries({ queryKey: kindsKey(projectId) }),
        queryClient.invalidateQueries({ queryKey: ["tasks", projectId] }),
      ]);
      return true;
    } catch {
      toast.error(t("error.save"));
      return false;
    }
  };
}
