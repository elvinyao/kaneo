import {
  useKaneoApi,
  useOpenTask,
  useT,
  useToast,
} from "@kaneo/plugin-sdk/web";
import { useQueryClient } from "@tanstack/react-query";
import { isoFromDay, ymdFromDay } from "../shared/day.js";
import type { Plan } from "../shared/plan.js";
import { useHistoryApi } from "./use-history-api.js";
import { kindsKey, planKey, relationsKey } from "./use-gantt-data.js";
import { usePlanApi } from "./use-plan-api.js";

type Where =
  | { kind: "kid"; parentId: string; parentKind: string | undefined }
  | { kind: "item"; sprintId: string | null };

type Input = {
  start: number;
  end: number;
  where: Where;
  status: string;
  kindFieldId: string | null;
};

// Creates a task over the dragged days, places it, then opens it so the title
// can be typed straight away. A sub-task takes its parent's 種別.
export function useCreateTask(projectId: string) {
  const kaneo = useKaneoApi();
  const openTask = useOpenTask();
  const queryClient = useQueryClient();
  const planApi = usePlanApi(projectId);
  const history = useHistoryApi(projectId);
  const toast = useToast();
  const t = useT();

  return async ({ start, end, where, status, kindFieldId }: Input) => {
    const kind = where.kind === "kid" ? where.parentKind : undefined;
    try {
      const task = await kaneo.post<{ id: string; title: string }>(
        `/task/${projectId}`,
        {
          title: t("create.untitled"),
          description: "",
          status,
          priority: "no-priority",
          startDate: isoFromDay(start),
          dueDate: isoFromDay(end),
          customFields:
            kind && kindFieldId
              ? [{ fieldId: kindFieldId, value: kind }]
              : undefined,
        },
      );
      if (where.kind === "kid") {
        await kaneo.post("/task-relation", {
          sourceTaskId: where.parentId,
          targetTaskId: task.id,
          relationType: "subtask",
        });
      } else if (where.sprintId) {
        const plan = queryClient.getQueryData<Plan>(planKey(projectId));
        await planApi.setMembership(task.id, where.sprintId, [
          ...(plan?.order ?? []),
          task.id,
        ]);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: relationsKey(projectId) }),
        queryClient.invalidateQueries({ queryKey: kindsKey(projectId) }),
        // Kaneo's own task list; realtime usually refreshes it first.
        queryClient.invalidateQueries({ queryKey: ["tasks", projectId] }),
      ]);
      await history
        .logChange("create", [
          {
            id: task.id,
            title: task.title,
            from: null,
            to: { start: ymdFromDay(start), end: ymdFromDay(end) },
          },
        ])
        .catch(() => undefined);
      openTask(task.id);
    } catch {
      toast.error(t("error.save"));
    }
  };
}
