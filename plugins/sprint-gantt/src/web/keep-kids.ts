import { type Arrangement, arrangementOf, type Model } from "./model.js";

// What to save before archiving a task with sub-tasks. Kaneo keeps them as
// its sub-tasks, so the gantt shows them as top-level tasks while it is gone:
// they take the rows right under it, in its Sprint, and later rows move down.
// It keeps its own row for when it is put back, until the next arrangement
// save, which drops tasks Kaneo no longer lists. Null when it has none.
export function keepKids(model: Model, parentId: string): Arrangement | null {
  const groups = [
    ...model.frames.map((f) => ({ frameId: f.id as string | null, ...f })),
    { frameId: null, items: model.loose },
  ];
  const group = groups.find((g) => g.items.some((i) => i.id === parentId));
  const parent = group?.items.find((i) => i.id === parentId);
  if (!group || !parent?.kids.length) return null;
  const { membership, rows, lanes } = arrangementOf(model);
  const order = [...group.items]
    .sort((a, b) => a.row - b.row)
    .flatMap((i) => (i === parent ? [i.id, ...i.kids.map((k) => k.id)] : i.id));
  order.forEach((id, row) => {
    rows[id] = row;
    if (group.frameId) membership[id] = group.frameId;
  });
  return { membership, rows, lanes };
}
