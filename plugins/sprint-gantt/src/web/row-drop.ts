import type { Layout } from "./layout.js";
import type { Model } from "./model.js";
import type { Drop, RowGroup } from "./place-row.js";

export const rowGroups = (model: Model): RowGroup[] => [
  ...model.frames.map((f) => ({
    sprintId: f.id,
    ids: f.items.map((i) => i.id),
  })),
  { sprintId: null, ids: model.loose.map((i) => i.id) },
];

// Where a row dropped at height `y` lands, and where to draw the marker.
export function dropAt(
  layout: Layout,
  model: Model,
  y: number,
): (Drop & { lineY: number }) | null {
  const groups = rowGroups(model);
  const size = (sprintId: string | null) =>
    groups.find((g) => g.sprintId === sprintId)?.ids.length ?? 0;
  for (const row of layout.rows) {
    if (y < row.y || y >= row.y + row.h) continue;
    switch (row.kind) {
      case "frame":
        return row.collapsed
          ? {
              sprintId: row.frame.id,
              index: size(row.frame.id),
              lineY: row.y + row.h,
            }
          : { sprintId: row.frame.id, index: 0, lineY: row.y + row.h };
      case "divider":
        return { sprintId: null, index: 0, lineY: row.y + row.h };
      case "blank":
        return {
          sprintId: row.frame?.id ?? null,
          index: size(row.frame?.id ?? null),
          lineY: row.y,
        };
      case "item":
      case "kid": {
        const item = row.item;
        const box = layout.itemBoxes.find((b) => b.item.id === item.id);
        if (!box) return null;
        const sprintId = box.frame?.id ?? null;
        const index =
          groups.find((g) => g.sprintId === sprintId)?.ids.indexOf(item.id) ??
          0;
        const after = y > (box.top + box.bottom) / 2;
        return {
          sprintId,
          index: after ? index + 1 : index,
          lineY: after ? box.bottom : box.top,
        };
      }
    }
  }
  return null;
}
