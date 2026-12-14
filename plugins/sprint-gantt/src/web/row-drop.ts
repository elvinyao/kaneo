import type { Layout } from "./layout.js";
import type { Frame, Model } from "./model.js";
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
  const row = layout.rows.find((r) => y >= r.y && y < r.y + r.h);
  if (!row) return null;
  const items = (frame: Frame | null) => frame?.items ?? model.loose;
  switch (row.kind) {
    case "frame":
      return {
        sprintId: row.frame.id,
        index: row.collapsed ? row.frame.items.length : 0,
        lineY: row.y + row.h,
      };
    case "divider":
      return { sprintId: null, index: 0, lineY: row.y + row.h };
    case "blank":
      return {
        sprintId: row.frame?.id ?? null,
        index: items(row.frame).length,
        lineY: row.y,
      };
    case "item":
    case "kid": {
      const { box } = row;
      const index = items(box.frame).findIndex((i) => i.id === box.item.id);
      const after = y > (box.top + box.bottom) / 2;
      return {
        sprintId: box.frame?.id ?? null,
        index: after ? index + 1 : index,
        lineY: after ? box.bottom : box.top,
      };
    }
  }
}
