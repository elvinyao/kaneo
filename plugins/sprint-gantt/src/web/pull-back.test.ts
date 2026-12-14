import { describe, expect, it } from "vite-plus/test";
import { changedTasks, outOfBounds } from "./drag-rules.js";
import type { Bar, Model } from "./model.js";
import { pullBack } from "./pull-back.js";

const bar = (id: string, start: number, end: number): Bar => ({
  id,
  title: id,
  start,
  end,
  status: "todo",
  assigneeName: null,
});

function model(): Model {
  return {
    frames: [
      {
        id: "s",
        name: "S",
        start: 0,
        end: 30,
        items: [
          // sticks out of the Sprint by 5 days, its kid moves with it
          { ...bar("late", 20, 35), kids: [bar("lateKid", 30, 35)] },
          // fine itself, one kid starts too early, one is longer than the box
          {
            ...bar("ok", 10, 14),
            kids: [bar("early", 8, 11), bar("long", 9, 16)],
          },
        ],
      },
    ],
    loose: [],
    undated: 0,
  };
}

describe("pullBack", () => {
  it("brings every bar inside its box and keeps lengths when they fit", () => {
    const before = model();
    const after = pullBack(before);
    expect([...outOfBounds(before)].sort()).toEqual(["early", "late", "long"]);
    expect(outOfBounds(after).size).toBe(0);
    const byId = new Map(changedTasks(before, after).map((c) => [c.id, c]));
    expect(byId.get("late")).toEqual({ id: "late", start: 15, end: 30 });
    expect(byId.get("lateKid")).toEqual({ id: "lateKid", start: 25, end: 30 });
    expect(byId.get("early")).toEqual({ id: "early", start: 10, end: 13 });
    expect(byId.get("long")).toEqual({ id: "long", start: 10, end: 14 });
    expect(byId.has("ok")).toBe(false);
  });
});

describe("pullBack outside Sprints", () => {
  it("fits sub-tasks into a row that belongs to no Sprint", () => {
    const m: Model = {
      frames: [],
      loose: [{ ...bar("p", 10, 20), kids: [bar("k", 18, 24)] }],
      undated: 0,
    };
    const back = pullBack(m);
    expect(back.loose[0]?.kids[0]).toMatchObject({ start: 14, end: 20 });
    expect(back.loose[0]).toMatchObject({ start: 10, end: 20 });
  });
});
