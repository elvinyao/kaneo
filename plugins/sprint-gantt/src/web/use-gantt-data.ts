import {
  useKaneoApi,
  usePluginApi,
  useProject,
  useProjectView,
} from "@kaneo/plugin-sdk/web";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Holiday, Plan } from "../shared/plan.js";
import type { Relation } from "./model.js";
import { withSubtasks } from "./with-subtasks.js";

const root = ["plugin", "sprint-gantt"] as const;
export const planKey = (projectId: string) =>
  [...root, "plan", projectId] as const;

type FieldValue = { taskId: string; fieldName: string; value: string | null };
type Capabilities = { updateTasks: boolean; manageSettings: boolean };

// Everything the view reads. Kaneo's task list has no parent links or custom
// field values, so those come from Kaneo's REST API as the signed-in user.
export function useGanttData(workspaceId: string, projectId: string) {
  const kaneo = useKaneoApi();
  const api = usePluginApi();
  const view = useProjectView();
  const project = useProject(projectId);

  const relations = useQuery({
    queryKey: [...root, "relations", projectId],
    queryFn: () => kaneo.get<Relation[]>(`/task-relation/project/${projectId}`),
  });
  const kinds = useQuery({
    queryKey: [...root, "kinds", projectId],
    queryFn: () =>
      kaneo.get<FieldValue[]>(`/custom-field/project/${projectId}/values`),
    select: (values) =>
      new Map(
        values
          .filter((v) => v.fieldName === "種別" && v.value)
          .map((v) => [v.taskId, v.value as string]),
      ),
  });
  const plan = useQuery({
    queryKey: planKey(projectId),
    queryFn: () => api.get<Plan>(`/projects/${projectId}/plan`),
  });
  const holidays = useQuery({
    queryKey: [...root, "holidays", workspaceId],
    queryFn: () =>
      api.get<{ holidays: Holiday[] }>(`/workspaces/${workspaceId}/holidays`),
    select: (data) => data.holidays,
  });
  const capabilities = useQuery({
    queryKey: [...root, "capabilities", workspaceId],
    queryFn: () =>
      kaneo.get<Capabilities>(`/workspace/${workspaceId}/capabilities`),
  });

  const queries = [project, relations, kinds, plan, holidays, capabilities];
  const links = useMemo(() => relations.data ?? [], [relations.data]);
  const tasks = useMemo(
    () => withSubtasks(view.tasks, view.allTasks, links),
    [view.tasks, view.allTasks, links],
  );
  return {
    tasks,
    columns: project.data?.columns ?? [],
    relations: links,
    kinds: kinds.data ?? new Map<string, string>(),
    plan: plan.data,
    holidays: holidays.data ?? [],
    canEdit: capabilities.data?.updateTasks ?? false,
    isLoading: view.isLoading || queries.some((q) => q.isLoading),
    error: view.error ?? queries.find((q) => q.error)?.error ?? null,
  };
}
