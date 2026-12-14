import { describe, expect, it } from "vite-plus/test";
import { layoutRows } from "./layout.js";
import type { Bar, Model } from "./model.js";
import { dropAt, rowGroups } from "./row-drop.js";

const bar = (id: string): Bar => ({
  id,
  title: id,
  start: 0,
  end: 5,
  status: "todo",
  assigneeName: null,
});

const model: Model = {
  frames: [
    {
      id: "s",
      name: "S",
      start: 0,
      end: 30,
      items: [
        { ...bar("a"), kids: [] },
        { ...bar("b"), kids: [] },
      ],
    },
  ],
  loose: [{ ...bar("x"), kids: [] }],
  undated: 0,
};
const none = new Set<string>();
const layout = layoutRows(model, {
  expanded: none,
  collapsed: none,
  blanks: true,
});

function rowOf(kind: string, id?: string) {
  const row = layout.rows.find(
    (r) =>
      r.kind === kind &&
      (id === undefined || ("item" in r && r.item.id === id)),
  );
  if (!row) throw new Error(`no ${kind} row`);
  return row;
}
const upper = (r: { y: number; h: number }) => r.y + 1;
const lower = (r: { y: number; h: number }) => r.y + r.h - 1;
const drop = (y: number) => {
  const at = dropAt(layout, model, y);
  return at && { sprintId: at.sprintId, index: at.index };
};

describe("rowGroups", () => {
  it("lists each Sprint's rows, then the rows outside any Sprint", () => {
    expect(rowGroups(model)).toEqual([
      { sprintId: "s", ids: ["a", "b"] },
      { sprintId: null, ids: ["x"] },
    ]);
  });
});

describe("dropAt", () => {
  it("puts a row before or after the one it is dropped on", () => {
    const b = rowOf("item", "b");
    expect(drop(upper(b))).toEqual({ sprintId: "s", index: 1 });
    expect(drop(lower(b))).toEqual({ sprintId: "s", index: 2 });
    expect(drop(lower(rowOf("item", "x")))).toEqual({
      sprintId: null,
      index: 1,
    });
  });

  it("puts a row first under a Sprint header and last on its empty row", () => {
    expect(drop(upper(rowOf("frame")))).toEqual({ sprintId: "s", index: 0 });
    expect(drop(upper(rowOf("blank")))).toEqual({ sprintId: "s", index: 2 });
  });

  it("takes a row out of every Sprint on the divider", () => {
    expect(drop(upper(rowOf("divider")))).toEqual({
      sprintId: null,
      index: 0,
    });
  });

  it("puts a row last in a collapsed Sprint", () => {
    const folded = layoutRows(model, {
      expanded: none,
      collapsed: new Set(["s"]),
      blanks: true,
    });
    const frame = folded.rows.find((r) => r.kind === "frame");
    expect(frame && dropAt(folded, model, upper(frame))).toMatchObject({
      sprintId: "s",
      index: 2,
    });
  });

  it("returns nothing below the last row", () => {
    expect(dropAt(layout, model, layout.height + 10)).toBeNull();
  });
});

describe("dropAt outside Sprints", () => {
  it("puts a row last on the empty row below the loose rows", () => {
    const blanks = layout.rows.filter((r) => r.kind === "blank");
    const loose = blanks.at(-1);
    expect(loose && drop(upper(loose))).toEqual({ sprintId: null, index: 1 });
  });

  it("uses the period box of an expanded row's sub-task", () => {
    const withKids: Model = {
      ...model,
      loose: [{ ...bar("x"), kids: [bar("k1"), bar("k2")] }],
    };
    const open = layoutRows(withKids, {
      expanded: new Set(["x"]),
      collapsed: none,
      blanks: false,
    });
    const lastKid = open.rows.filter((r) => r.kind === "kid").at(-1);
    expect(lastKid && dropAt(open, withKids, lower(lastKid))).toMatchObject({
      sprintId: null,
      index: 1,
    });
  });
});
