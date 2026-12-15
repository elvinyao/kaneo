import {
  useKaneoApi,
  usePluginApi,
  useProject,
  useProjectView,
} from "@kaneo/plugin-sdk/web";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Holidays, Plan } from "../shared/plan.js";
import type { Relation } from "./model.js";
import { withSubtasks } from "./with-subtasks.js";

export const root = ["plugin", "sprint-gantt"] as const;
export const planKey = (projectId: string) =>
  [...root, "plan", projectId] as const;
export const relationsKey = (projectId: string) =>
  [...root, "relations", projectId] as const;
export const kindsKey = (projectId: string) =>
  [...root, "kinds", projectId] as const;
export const holidaysKey = (workspaceId: string) =>
  [...root, "holidays", workspaceId] as const;
export const colorsKey = (workspaceId: string) =>
  [...root, "colors", workspaceId] as const;

// The project field that tells テーマ from 一時タスク.
export const KIND_FIELD = "種別";
// The project field (a dropdown) whose value colours a bar.
export const WORK_FIELD = "作業";

type FieldValue = { taskId: string; fieldId: string; value: string | null };
type FieldDefinition = { id: string; name: string; options?: string[] | null };
type Capabilities = { updateTasks: boolean; manageSettings: boolean };
type Member = { id: string; name: string };

// Everything the view reads. Kaneo's task list has no parent links or custom
// field values, so those come from Kaneo's REST API as the signed-in user.
export function useGanttData(workspaceId: string, projectId: string) {
  const kaneo = useKaneoApi();
  const api = usePluginApi();
  const view = useProjectView();
  const project = useProject(projectId);

  const relations = useQuery({
    queryKey: relationsKey(projectId),
    queryFn: () => kaneo.get<Relation[]>(`/task-relation/project/${projectId}`),
  });
  const kinds = useQuery({
    queryKey: kindsKey(projectId),
    queryFn: async () => {
      const [fields, values] = await Promise.all([
        kaneo.get<FieldDefinition[]>(`/custom-field/project/${projectId}`),
        kaneo.get<FieldValue[]>(`/custom-field/project/${projectId}/values`),
      ]);
      const read = (name: string) => {
        const field = fields.find((f) => f.name === name) ?? null;
        const byTask = new Map(
          values
            .filter((v) => v.fieldId === field?.id && v.value)
            .map((v) => [v.taskId, v.value as string]),
        );
        return {
          fieldId: field?.id ?? null,
          options: field?.options ?? [],
          byTask,
        };
      };
      return { kind: read(KIND_FIELD), work: read(WORK_FIELD) };
    },
  });
  const plan = useQuery({
    queryKey: planKey(projectId),
    queryFn: () => api.get<Plan>(`/projects/${projectId}/plan`),
  });
  const holidays = useQuery({
    queryKey: holidaysKey(workspaceId),
    queryFn: () => api.get<Holidays>(`/workspaces/${workspaceId}/holidays`),
  });
  const colors = useQuery({
    queryKey: colorsKey(workspaceId),
    queryFn: () =>
      api.get<Record<string, string>>(`/workspaces/${workspaceId}/colors`),
  });
  const capabilities = useQuery({
    queryKey: [...root, "capabilities", workspaceId],
    queryFn: () =>
      kaneo.get<Capabilities>(`/workspace/${workspaceId}/capabilities`),
  });
  const members = useQuery({
    queryKey: [...root, "members", workspaceId],
    queryFn: () => kaneo.get<Member[]>(`/workspace/${workspaceId}/members`),
    select: (list) => new Map(list.map((m) => [m.id, m.name])),
  });

  const queries = [project, relations, kinds, plan, holidays, capabilities];
  const links = useMemo(() => relations.data ?? [], [relations.data]);
  const tasks = useMemo(
    () => withSubtasks(view.tasks, view.allTasks, links),
    [view.tasks, view.allTasks, links],
  );
  return {
    tasks,
    allTasks: view.allTasks,
    columns: project.data?.columns ?? [],
    relations: links,
    kinds: kinds.data?.kind.byTask ?? new Map<string, string>(),
    kindFieldId: kinds.data?.kind.fieldId ?? null,
    kindOptions: kinds.data?.kind.options ?? [],
    works: kinds.data?.work.byTask ?? new Map<string, string>(),
    work: {
      fieldId: kinds.data?.work.fieldId ?? null,
      options: kinds.data?.work.options ?? [],
    },
    colors: colors.data ?? {},
    plan: plan.data,
    holidays: holidays.data ?? { statutory: [], company: [] },
    members: members.data ?? new Map<string, string>(),
    canEdit: capabilities.data?.updateTasks ?? false,
    canAdmin: capabilities.data?.manageSettings ?? false,
    isLoading: view.isLoading || queries.some((q) => q.isLoading),
    error: view.error ?? queries.find((q) => q.error)?.error ?? null,
  };
}

export type GanttData = ReturnType<typeof useGanttData>;
