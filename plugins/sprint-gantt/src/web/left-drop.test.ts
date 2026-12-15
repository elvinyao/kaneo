import { describe, expect, it } from "vite-plus/test";
import { dayFromYmd as d } from "../shared/day.js";
import {
  GROUP_ROW_HEIGHT,
  HEADER_HEIGHT,
  layoutRows,
  ROW_HEIGHT,
} from "./layout.js";
import { type Dragged, laneRows, leftDrop } from "./left-drop.js";
import { frame, item, kid, model } from "./test-model.js";

const m = () =>
  model(
    [
      frame("s1", d("2026-12-01"), d("2026-12-31"), [
        item("p", d("2026-12-14"), d("2026-12-25"), {
          kids: [kid("k1", d("2026-12-15"), d("2026-12-16"))],
        }),
        item("q", d("2026-12-02"), d("2026-12-04"), { row: 1 }),
      ]),
      frame("s2", d("2027-01-04"), d("2027-01-29"), [
        item("r", d("2027-01-05"), d("2027-01-06")),
      ]),
    ],
    [item("x", d("2026-12-07"), d("2026-12-07"))],
  );

const dragItem = (
  id: string,
  frameId: string | null,
  row: number,
  hasKids = false,
): Dragged => ({ id, kind: "item", hasKids, frameId, row });
const dragKid: Dragged = {
  id: "k1",
  kind: "kid",
  hasKids: false,
  frameId: null,
  row: 0,
};

describe("leftDrop", () => {
  it("handles Sprint headers, empty rows, gaps and dropping below everything", () => {
    const empty = layoutRows(model([]), new Set());
    expect(leftDrop(empty, 50, dragKid, () => false)).toBeNull();

    const layout = layoutRows(m(), new Set(["s2"]), {
      row: true,
      laneOf: null,
    });
    const [s1, s2, loose] = layout.groups;
    if (!s1 || !s2 || !loose) throw new Error("fixture");
    // Open Sprint header: insert at row 0; folded Sprint header: append at end.
    expect(leftDrop(layout, HEADER_HEIGHT + 5, dragKid, () => false)).toEqual({
      place: { frameId: "s1", row: 0 },
      mark: { line: HEADER_HEIGHT + GROUP_ROW_HEIGHT },
    });
    expect(
      leftDrop(layout, (s2.headY as number) + 5, dragKid, () => false),
    ).toEqual({
      place: { frameId: "s2", row: 1 },
      mark: { line: (s2.headY as number) + GROUP_ROW_HEIGHT },
    });
    // Empty row at the bottom of s1; p leaving row 0 shifts indices down by 1.
    const blank = s1.bands[2];
    if (!blank) throw new Error("blank");
    expect(
      leftDrop(layout, blank.y + 4, dragItem("p", "s1", 0, true), () => false),
    ).toEqual({
      place: { frameId: "s1", row: 1 },
      mark: { line: blank.y },
    });
    // In a gap between groups: the nearer of the end of s1 and the next start.
    expect(leftDrop(layout, s1.bottom + 2, dragKid, () => false)).toEqual({
      place: { frameId: "s1", row: 2 },
      mark: { line: s1.bottom },
    });
    const firstLoose = loose.bands[0];
    if (!firstLoose) throw new Error("loose");
    expect(leftDrop(layout, firstLoose.y - 1, dragKid, () => false)).toEqual({
      place: { frameId: null, row: 0 },
      mark: { line: firstLoose.y },
    });
    // Above the first header: the start of the first Sprint's rows.
    expect(leftDrop(layout, 5, dragKid, () => false)?.place).toEqual({
      frameId: "s1",
      row: 0,
    });
    // Below everything: end of the last group, adjusting for a task from it.
    expect(leftDrop(layout, loose.bottom + 10, dragKid, () => false)).toEqual({
      place: { frameId: null, row: 1 },
      mark: { line: loose.bottom },
    });
    expect(
      leftDrop(layout, loose.bottom + 10, dragItem("x", null, 0), () => false),
    ).toEqual({
      place: { frameId: null, row: 0 },
      mark: { line: loose.bottom },
    });
    // Below a folded Sprint that is last: after its hidden rows.
    const foldedLast = layoutRows(
      model([m().frames[1] as never]),
      new Set(["s2"]),
    );
    expect(leftDrop(foldedLast, 200, dragKid, () => false)?.place).toEqual({
      frameId: "s2",
      row: 1,
    });
  });

  it("splits a plain bar into top edge, middle (into) and bottom edge", () => {
    const layout = layoutRows(m(), new Set(), { row: true, laneOf: null });
    const q = layout.groups[0]?.bands[1];
    if (!q) throw new Error("q");
    const fromX = dragItem("x", null, 0);
    expect(leftDrop(layout, q.y + 2, fromX, () => false)).toEqual({
      place: { frameId: "s1", row: 1 },
      mark: { line: q.y },
    });
    expect(leftDrop(layout, q.y + ROW_HEIGHT / 2, fromX, () => false)).toEqual({
      place: { parentId: "q", lane: 0 },
      mark: { top: q.y, height: ROW_HEIGHT },
    });
    expect(leftDrop(layout, q.y + ROW_HEIGHT - 2, fromX, () => false)).toEqual({
      place: { frameId: "s1", row: 2 },
      mark: { line: q.y + ROW_HEIGHT },
    });
    // A task with sub-tasks (or the row itself) splits only at the midpoint.
    const fromP = dragItem("p", "s1", 0, true);
    expect(leftDrop(layout, q.y + 10, fromP, () => false)).toEqual({
      place: { frameId: "s1", row: 0 },
      mark: { line: q.y },
    });
    expect(
      leftDrop(layout, q.y + 20, dragItem("q", "s1", 1), () => false),
    ).toEqual({
      place: { frameId: "s1", row: 1 },
      mark: { line: q.y + ROW_HEIGHT },
    });
  });

  it("targets a parent box's head, lanes when expanded, or whole band when folded", () => {
    const layout = layoutRows(m(), new Set(), { row: true, laneOf: null });
    const pBand = layout.groups[0]?.bands[0];
    const pBox = layout.boxes[0];
    if (!pBand || !pBox) throw new Error("p");
    const [lane0] = laneRows(pBox, 1);
    if (!lane0) throw new Error("lane0");
    const fromQ = dragItem("q", "s1", 1);

    // Top edge reorders above p; middle of head adds a new lane at the bottom.
    expect(leftDrop(layout, pBand.y + 2, fromQ, () => true)?.place).toEqual({
      frameId: "s1",
      row: 0,
    });
    expect(leftDrop(layout, pBand.y + 12, fromQ, () => true)).toEqual({
      place: { parentId: "p", lane: 1 },
      mark: { top: pBand.y, height: 22 },
    });
    // Expanded: a lane targets that lane; below the last lane goes after p.
    expect(leftDrop(layout, lane0.top + 4, fromQ, () => true)).toEqual({
      place: { parentId: "p", lane: 0 },
      mark: { top: lane0.top, height: lane0.height },
    });
    expect(leftDrop(layout, pBand.y + pBand.h - 2, fromQ, () => true)).toEqual({
      place: { frameId: "s1", row: 1 },
      mark: { line: pBand.y + pBand.h },
    });
    // Folded: body drops into a new lane, bottom edge goes after p.
    expect(leftDrop(layout, pBand.y + 30, fromQ, () => false)).toEqual({
      place: { parentId: "p", lane: 1 },
      mark: { top: pBand.y, height: pBand.h },
    });
    expect(leftDrop(layout, pBand.y + pBand.h - 2, fromQ, () => false)).toEqual(
      {
        place: { frameId: "s1", row: 1 },
        mark: { line: pBand.y + pBand.h },
      },
    );
    // Dragging p itself over its own body never nests into p.
    expect(
      leftDrop(layout, lane0.top + 4, dragItem("p", "s1", 0, true), () => true),
    ).toEqual({
      place: { frameId: "s1", row: 0 },
      mark: { line: pBand.y + pBand.h },
    });
  });
});
