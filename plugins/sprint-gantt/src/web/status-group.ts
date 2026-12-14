import type { PluginProjectColumn } from "@kaneo/plugin-sdk/web";
import type { StatusGroup } from "./model.js";

// Kaneo columns only say whether they are final. Until the plugin stores its
// own column -> group mapping, guess "doing" from the column slug.
export function statusGroupOf(columns: readonly PluginProjectColumn[]) {
  const bySlug = new Map(columns.map((c) => [c.slug, c]));
  return (status: string): StatusGroup => {
    const column = bySlug.get(status);
    if (column?.isFinal) return "done";
    return /progress|review|doing/.test(status) ? "doing" : "todo";
  };
}
