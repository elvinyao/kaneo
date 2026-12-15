import { usePluginApi, useT, useToast } from "@kaneo/plugin-sdk/web";
import { useQueryClient } from "@tanstack/react-query";
import { colorsKey } from "./use-gantt-data.js";

// Personal colours: anyone sets their own; admins set anyone's.
export function useColorApi(workspaceId: string) {
  const api = usePluginApi();
  const queryClient = useQueryClient();
  const toast = useToast();
  const t = useT();
  const base = `/workspaces/${workspaceId}/colors`;

  // `who` is a user id, or "me" for the person signed in.
  return async (changes: { who: string; color: string }[]) => {
    try {
      await Promise.all(
        changes.map(({ who, color }) => api.put(`${base}/${who}`, { color })),
      );
      return true;
    } catch {
      toast.error(t("error.save"));
      return false;
    } finally {
      await queryClient.invalidateQueries({ queryKey: colorsKey(workspaceId) });
    }
  };
}
