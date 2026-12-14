import { describe, expect, it } from "vite-plus/test";
import { makeCalendar } from "./calendar.js";
import { dayFromYmd as d } from "../shared/day.js";
import {
  applyDrag,
  changedTasks,
  clampDrag,
  outOfBounds,
  overflowingBoxes,
} from "./drag-rules.js";
import type { Bar, Model } from "./model.js";

const bar = (id: string, start: string, end: string): Bar => ({
  id,
  title: id,
  start: d(start),
  end: d(end),
  status: "todo",
  assigneeName: null,
});

function model(): Model {
  return {
    frames: [
      {
        id: "sprint",
        name: "Sprint",
        start: d("2026-12-01"),
        end: d("2027-01-31"),
        items: [
          {
            ...bar("theme", "2026-12-07", "2027-01-29"),
            kids: [
              bar("research", "2026-12-07", "2026-12-18"),
              bar("test", "2027-01-25", "2027-01-29"),
            ],
          },
        ],
      },
    ],
    loose: [],
    undated: 0,
  };
}

const plain = makeCalendar(new Map(), false).shift;
function need<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("missing fixture");
  return value;
}
const sprint = (m: Model) => need(m.frames[0]);
const theme = (m: Model) => need(sprint(m).items[0]);
const kid = (m: Model, i: number) => need(theme(m).kids[i]);

describe("clampDrag", () => {
  it("stops a sub-task at the start of its period box", () => {
    const r = clampDrag(
      model(),
      { kind: "kid", id: "research", mode: "move" },
      -5,
      plain,
    );
    expect(r.applied).toBe(0);
    expect(kid(r.model, 0).start).toBe(d("2026-12-07"));
  });

  it("lets a sub-task move inside its period box", () => {
    const r = clampDrag(
      model(),
      { kind: "kid", id: "research", mode: "move" },
      3,
      plain,
    );
    expect(r.applied).toBe(3);
    expect(kid(r.model, 0).end).toBe(d("2026-12-21"));
  });

  it("moves the sub-tasks with their parent and stops at the Sprint frame", () => {
    const r = clampDrag(
      model(),
      { kind: "item", id: "theme", mode: "move" },
      10,
      plain,
    );
    expect(r.applied).toBe(2);
    expect(theme(r.model).end).toBe(d("2027-01-31"));
    expect(kid(r.model, 1).end).toBe(d("2027-01-31"));
  });

  it("does not shrink a parent past its outermost sub-task", () => {
    const r = clampDrag(
      model(),
      { kind: "item", id: "theme", mode: "end" },
      -10,
      plain,
    );
    expect(r.applied).toBe(0);
  });

  it("does not shrink a Sprint past its tasks", () => {
    const r = clampDrag(
      model(),
      { kind: "frame", id: "sprint", mode: "start" },
      10,
      plain,
    );
    expect(r.applied).toBe(6);
    expect(sprint(r.model).start).toBe(d("2026-12-07"));
  });

  it("counts working days when weekends are hidden", () => {
    const workdays = makeCalendar(new Map(), true).shift;
    // 2026-12-18 is a Friday; one working day later is Monday 12-21.
    const r = clampDrag(
      model(),
      { kind: "kid", id: "research", mode: "end" },
      1,
      workdays,
    );
    expect(kid(r.model, 0).end).toBe(d("2026-12-21"));
  });
});

describe("out-of-bounds dates", () => {
  it("are reported and can be dragged back in", () => {
    const m = model();
    kid(m, 0).start = d("2026-12-01");
    expect(outOfBounds(m)).toEqual(new Set(["research"]));
    expect(overflowingBoxes(m)).toEqual(new Set(["theme"]));
    const back = applyDrag(
      m,
      { kind: "kid", id: "research", mode: "start" },
      6,
      plain,
    );
    expect(back && outOfBounds(back).size).toBe(0);
    expect(back && overflowingBoxes(back).size).toBe(0);
  });

  it("flag the Sprint frame a period box spills out of", () => {
    const m = model();
    theme(m).end = d("2027-02-05");
    expect(outOfBounds(m)).toEqual(new Set(["theme"]));
    expect(overflowingBoxes(m)).toEqual(new Set(["sprint"]));
  });
});

describe("changedTasks", () => {
  it("lists the parent and every moved sub-task", () => {
    const before = model();
    const after = clampDrag(
      before,
      { kind: "item", id: "theme", mode: "move" },
      1,
      plain,
    ).model;
    expect(changedTasks(before, after).map((c) => c.id)).toEqual([
      "theme",
      "research",
      "test",
    ]);
  });
});

describe("applyDrag", () => {
  it("returns null for a bar or Sprint that is not in the model", () => {
    for (const target of [
      { kind: "frame", id: "gone", mode: "end" },
      { kind: "item", id: "gone", mode: "move" },
      { kind: "kid", id: "gone", mode: "move" },
    ] as const) {
      expect(applyDrag(model(), target, 1, plain)).toBeNull();
    }
  });

  it("finds bars outside any Sprint and in later rows", () => {
    const m = model();
    m.loose.push({
      ...bar("loose", "2026-12-01", "2026-12-10"),
      kids: [bar("looseKid", "2026-12-02", "2026-12-03")],
    });
    const moved = applyDrag(
      m,
      { kind: "kid", id: "looseKid", mode: "move" },
      2,
      plain,
    );
    expect(moved?.loose[0]?.kids[0]?.start).toBe(d("2026-12-04"));
  });
});
