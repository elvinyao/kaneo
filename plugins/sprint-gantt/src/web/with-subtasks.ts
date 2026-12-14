import type { PluginTask } from "@kaneo/plugin-sdk/web";
import type { Relation } from "./model.js";

// Kaneo's toolbar filters (種別, assignee, "include sub tasks") decide which
// top-level tasks show. Sub-tasks of a shown parent always come along, so a
// period box is never drawn empty just because the board hides sub-tasks.
export function withSubtasks(
  visible: PluginTask[],
  all: PluginTask[],
  relations: Relation[],
): PluginTask[] {
  const shown = new Set(visible.map((t) => t.id));
  const byId = new Map(all.map((t) => [t.id, t]));
  const result = [...visible];
  for (const r of relations) {
    if (r.relationType !== "subtask" || !shown.has(r.sourceTaskId)) continue;
    const kid = byId.get(r.targetTaskId);
    if (kid && !shown.has(kid.id)) {
      shown.add(kid.id);
      result.push(kid);
    }
  }
  return result;
}
