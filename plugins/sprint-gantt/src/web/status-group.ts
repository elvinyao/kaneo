import type { PluginProjectColumn } from "@kaneo/plugin-sdk/web";
import type { StatusGroup } from "../shared/plan.js";

// A column's group when no admin has mapped it yet.
export function guessGroup(column: PluginProjectColumn): StatusGroup {
  const text = `${column.slug} ${column.name}`.toLowerCase();
  if (/cancel|abort|中止|取消/.test(text)) return "canceled";
  if (column.isFinal) return "done";
  if (/progress|review|doing|進行|进行/.test(text)) return "doing";
  return "todo";
}

export function statusGroupOf(
  columns: readonly PluginProjectColumn[],
  mapping: Readonly<Record<string, StatusGroup>>,
) {
  const bySlug = new Map(columns.map((c) => [c.slug, c]));
  return (status: string): StatusGroup => {
    const mapped = mapping[status];
    if (mapped) return mapped;
    const column = bySlug.get(status);
    return column ? guessGroup(column) : "todo";
  };
}
