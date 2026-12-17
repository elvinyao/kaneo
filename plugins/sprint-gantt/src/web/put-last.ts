import type { Arrangement } from "./model.js";

// Puts a task on the row below every other row of a group (a Sprint, or
// below every Sprint when null), hidden tasks' rows included.
export function putLast(
  a: Arrangement,
  id: string,
  sprintId: string | null,
): Arrangement {
  const taken = Object.entries(a.rows)
    .filter(([x]) => x !== id && (a.membership[x] ?? null) === sprintId)
    .map(([, row]) => row);
  return { ...a, rows: { ...a.rows, [id]: Math.max(-1, ...taken) + 1 } };
}
