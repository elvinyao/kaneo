import { useKaneoApi, useT, useToast } from "@kaneo/plugin-sdk/web";
import { useQueryClient } from "@tanstack/react-query";
import { isoFromDay, ymdFromDay } from "../shared/day.js";
import type { Plan } from "../shared/plan.js";
import type { Arrangement } from "./model.js";
import type { NewWhere } from "./place-new.js";
import { useHistoryApi } from "./use-history-api.js";
import { kindsKey, planKey, relationsKey } from "./use-gantt-data.js";
import { usePlanApi } from "./use-plan-api.js";

type Field = { fieldId: string | null; value: string | null | undefined };

type Input = {
  title: string;
  start: number;
  end: number;
  where: NewWhere;
  slot: number;
  status: string;
  assigneeId: string | null;
  // 種別 (a sub-task takes its parent's) and 作業.
  fields: Field[];
  // Where the gantt shows every task now. Saved along with the new task, so
  // tasks never placed (made on the board) keep their rows above it.
  shown: Arrangement;
};

// Creates a task from the toolbar form and puts it in its row.
export function useCreateTask(projectId: string) {
  const kaneo = useKaneoApi();
  const queryClient = useQueryClient();
  const planApi = usePlanApi(projectId);
  const history = useHistoryApi(projectId);
  const toast = useToast();
  const t = useT();

  return async (input: Input): Promise<boolean> => {
    const { start, end, where } = input;
    const customFields = input.fields.flatMap(({ fieldId, value }) =>
      fieldId && value ? [{ fieldId, value }] : [],
    );
    try {
      const task = await kaneo.post<{ id: string; title: string }>(
        `/task/${projectId}`,
        {
          title: input.title,
          description: "",
          status: input.status,
          priority: "no-priority",
          startDate: isoFromDay(start),
          dueDate: isoFromDay(end),
          userId: input.assigneeId ?? undefined,
          customFields: customFields.length ? customFields : undefined,
        },
      );
      if (where.kind === "kid") {
        await kaneo.post("/task-relation", {
          sourceTaskId: where.parentId,
          targetTaskId: task.id,
          relationType: "subtask",
        });
      }
      const plan = queryClient.getQueryData<Plan>(planKey(projectId));
      if (plan) {
        const { membership } = plan;
        const rows = { ...plan.rows, ...input.shown.rows };
        const lanes = { ...plan.lanes, ...input.shown.lanes };
        await planApi.setArrangement(
          where.kind === "kid"
            ? { membership, rows, lanes: { ...lanes, [task.id]: input.slot } }
            : {
                membership: where.sprintId
                  ? { ...membership, [task.id]: where.sprintId }
                  : membership,
                rows: { ...rows, [task.id]: input.slot },
                lanes,
              },
        );
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: relationsKey(projectId) }),
        queryClient.invalidateQueries({ queryKey: kindsKey(projectId) }),
        // Kaneo's own task list; realtime usually refreshes it first.
        queryClient.invalidateQueries({ queryKey: ["tasks", projectId] }),
      ]);
      await history
        .logChange("create", {
          tasks: [
            {
              id: task.id,
              title: task.title,
              from: null,
              to: { start: ymdFromDay(start), end: ymdFromDay(end) },
            },
          ],
        })
        .catch(() => undefined);
      return true;
    } catch {
      toast.error(t("error.save"));
      return false;
    }
  };
}
