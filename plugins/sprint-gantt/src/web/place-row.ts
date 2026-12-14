export type RowGroup = { sprintId: string | null; ids: string[] };
export type Drop = { sprintId: string | null; index: number };

// Move one top-level row to a position in a group. Returns the full display
// order across groups and the row's Sprint, or null when nothing changes.
export function placeRow(groups: readonly RowGroup[], id: string, drop: Drop) {
  const from = groups.find((g) => g.ids.includes(id));
  if (!from) return null;
  const next = groups.map((g) => ({
    ...g,
    ids: g.ids.filter((x) => x !== id),
  }));
  const target = next.find((g) => g.sprintId === drop.sprintId);
  if (!target) return null;
  const fromIndex = from.ids.indexOf(id);
  // Indexes count rows as they are shown, including the dragged one.
  const index =
    from === groups.find((g) => g.sprintId === drop.sprintId) &&
    drop.index > fromIndex
      ? drop.index - 1
      : drop.index;
  target.ids.splice(Math.max(0, Math.min(index, target.ids.length)), 0, id);
  const before = groups.flatMap((g) => g.ids);
  const order = next.flatMap((g) => g.ids);
  const moved = from.sprintId !== drop.sprintId;
  if (!moved && order.every((x, i) => x === before[i])) return null;
  return { order, sprintId: drop.sprintId, moved };
}
