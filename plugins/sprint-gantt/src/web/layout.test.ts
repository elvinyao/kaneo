import { describe, expect, it } from "vite-plus/test";
import { layoutRows } from "./layout.js";
import type { Bar, Model } from "./model.js";

const bar = (id: string, start: number, end: number): Bar => ({
  id,
  title: id,
  start,
  end,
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
      items: [{ ...bar("t", 0, 10), kids: [bar("k1", 0, 5), bar("k2", 3, 8)] }],
    },
  ],
  loose: [{ ...bar("x", 0, 2), kids: [] }],
  undated: 0,
};
const kinds = (rows: { kind: string }[]) => rows.map((r) => r.kind);
const none = new Set<string>();

describe("layoutRows", () => {
  it("draws sub-tasks inside the period box until the row is expanded", () => {
    const folded = layoutRows(model, {
      expanded: none,
      collapsed: none,
      blanks: false,
    });
    expect(kinds(folded.rows)).toEqual(["frame", "item", "divider", "item"]);
    const open = layoutRows(model, {
      expanded: new Set(["t"]),
      collapsed: none,
      blanks: false,
    });
    expect(kinds(open.rows)).toEqual([
      "frame",
      "item",
      "kid",
      "kid",
      "divider",
      "item",
    ]);
    const box = open.itemBoxes[0];
    const lastKid = open.rows[3];
    expect(box && lastKid && box.bottom >= lastKid.y + lastKid.h).toBe(true);
  });

  it("hides a collapsed Sprint's rows and adds empty rows only for editors", () => {
    const r = layoutRows(model, {
      expanded: none,
      collapsed: new Set(["s"]),
      blanks: true,
    });
    expect(kinds(r.rows)).toEqual(["frame", "divider", "item", "blank"]);
    const open = layoutRows(model, {
      expanded: none,
      collapsed: none,
      blanks: true,
    });
    expect(kinds(open.rows)).toEqual([
      "frame",
      "item",
      "blank",
      "divider",
      "item",
      "blank",
    ]);
  });
});

describe("layoutRows without loose rows", () => {
  it("draws no divider when nothing sits outside the Sprints", () => {
    const r = layoutRows(
      { ...model, loose: [] },
      { expanded: none, collapsed: none, blanks: false },
    );
    expect(kinds(r.rows)).toEqual(["frame", "item"]);
  });
});
