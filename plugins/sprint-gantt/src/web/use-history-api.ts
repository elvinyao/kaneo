import { usePluginApi } from "@kaneo/plugin-sdk/web";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ArchiveChange,
  ChangeEntry,
  ChangeReason,
  MoveChange,
  ParentChange,
  TaskChange,
  TaskState,
  Version,
  VersionMeta,
} from "../shared/history.js";
import { root } from "./use-gantt-data.js";

// What one log entry holds; empty lists are left out.
export type Changes = {
  tasks?: TaskChange[];
  parents?: ParentChange[];
  archived?: ArchiveChange[];
  moved?: MoveChange[];
};

const historyKey = (projectId: string) =>
  [...root, "history", projectId] as const;

export function useHistoryApi(projectId: string) {
  const api = usePluginApi();
  const queryClient = useQueryClient();
  const base = `/projects/${projectId}`;
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: historyKey(projectId) });

  return {
    async logChange(
      reason: Exclude<ChangeReason, "dueDate" | "plan">,
      changes: Changes,
    ) {
      const parts = Object.fromEntries(
        Object.entries(changes).filter(([, list]) => list.length > 0),
      );
      if (Object.keys(parts).length === 0) return;
      await api.post(`${base}/history`, { reason, tasks: [], ...parts });
      await refresh();
    },
    async saveDaily(
      tasks: Record<string, TaskState>,
      parents: Record<string, string>,
    ) {
      await api.put(`${base}/versions/daily`, { tasks, parents });
      await refresh();
    },
    async saveNamed(
      name: string,
      tasks: Record<string, TaskState>,
      parents: Record<string, string>,
    ) {
      await api.post(`${base}/versions`, { name, tasks, parents });
      await refresh();
    },
  };
}

export function useVersions(projectId: string, enabled: boolean) {
  const api = usePluginApi();
  return useQuery({
    queryKey: [...historyKey(projectId), "versions"],
    queryFn: () => api.get<VersionMeta[]>(`/projects/${projectId}/versions`),
    enabled,
    // Plan changes and due dates edited elsewhere are logged on the server,
    // so the dialog reads fresh lists each time it opens.
    refetchOnMount: "always",
  });
}

export function useVersion(projectId: string, id: string | null) {
  const api = usePluginApi();
  return useQuery({
    queryKey: [...historyKey(projectId), "version", id],
    queryFn: () => api.get<Version>(`/projects/${projectId}/versions/${id}`),
    enabled: id !== null,
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export function useHistoryDays(projectId: string, enabled: boolean) {
  const api = usePluginApi();
  return useQuery({
    queryKey: [...historyKey(projectId), "days"],
    queryFn: () => api.get<string[]>(`/projects/${projectId}/history`),
    enabled,
    refetchOnMount: "always",
  });
}

export function useHistoryDay(projectId: string, day: string | null) {
  const api = usePluginApi();
  return useQuery({
    queryKey: [...historyKey(projectId), "day", day],
    queryFn: () =>
      api.get<ChangeEntry[]>(`/projects/${projectId}/history/${day}`),
    enabled: day !== null,
    refetchOnMount: "always",
  });
}
