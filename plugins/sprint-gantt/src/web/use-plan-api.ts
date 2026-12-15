import {
  isPluginApiError,
  usePluginApi,
  useT,
  useToast,
} from "@kaneo/plugin-sdk/web";
import { useQueryClient } from "@tanstack/react-query";
import type { Plan, StatusGroup } from "../shared/plan.js";
import type { Arrangement } from "./model.js";
import { planKey } from "./use-gantt-data.js";

type SprintFields = { name: string; start: string; end: string };

// Plan changes sent with the revision on screen. When someone else changed
// the plan first, the server says 409 and the latest plan is loaded instead.
export function usePlanApi(projectId: string) {
  const api = usePluginApi();
  const queryClient = useQueryClient();
  const toast = useToast();
  const t = useT();
  const base = `/projects/${projectId}`;
  const rev = () =>
    queryClient.getQueryData<Plan>(planKey(projectId))?.rev ?? 0;

  const send = async (request: (rev: number) => Promise<Plan>) => {
    try {
      const plan = await request(rev());
      queryClient.setQueryData(planKey(projectId), plan);
      return true;
    } catch (error) {
      if (isPluginApiError(error) && error.status === 409) {
        toast.info(t("error.conflict"));
      } else {
        toast.error(t("error.save"));
      }
      await queryClient.invalidateQueries({ queryKey: planKey(projectId) });
      return false;
    }
  };

  return {
    addSprint: (s: SprintFields) =>
      send((rev) => api.post<Plan>(`${base}/sprints`, { ...s, rev })),
    updateSprint: (id: string, s: SprintFields) =>
      send((rev) => api.put<Plan>(`${base}/sprints/${id}`, { ...s, rev })),
    removeSprint: (id: string) =>
      send((rev) => api.delete<Plan>(`${base}/sprints/${id}?rev=${rev}`)),
    setArrangement: (arrangement: Arrangement) =>
      send((rev) =>
        api.put<Plan>(`${base}/arrangement`, { ...arrangement, rev }),
      ),
    setStatusGroups: (groups: Record<string, StatusGroup>) =>
      send((rev) => api.put<Plan>(`${base}/status-groups`, { groups, rev })),
    setWorkColors: (colors: Record<string, string>) =>
      send((rev) => api.put<Plan>(`${base}/work-colors`, { colors, rev })),
    restorePlan: (versionId: string) =>
      send((rev) => api.post<Plan>(`${base}/plan/restore`, { versionId, rev })),
  };
}
