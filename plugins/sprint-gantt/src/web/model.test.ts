import type { PluginTask } from "@kaneo/plugin-sdk/web";
import { describe, expect, it } from "vite-plus/test";
import { dayFromYmd } from "../shared/day.js";
import { emptyPlan, normalizePlan } from "../shared/plan.js";
import { allBars, arrangementOf, buildModel } from "./model.js";

const task = (
  id: string,
  start: string | null,
  due: string | null,
  more: Partial<PluginTask> = {},
): PluginTask => ({
  id,
  projectId: "p",
  number: null,
  title: id,
  description: null,
  status: "to-do",
  priority: null,
  assigneeId: null,
  assigneeName: null,
  startDate: start,
  dueDate: due,
  ...more,
});

const sub = (parent: string, kid: string) => ({
  id: `${parent}:${kid}`,
  sourceTaskId: parent,
  targetTaskId: kid,
  relationType: "subtask",
});

const base = { statusOf: () => "todo" as const, workOf: () => null };

function need<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("missing fixture");
  return value;
}

describe("buildModel", () => {
  const tasks = [
    task("theme", "2026-12-07T00:00:00Z", "2027-01-29T00:00:00Z", {
      assigneeId: "u1",
    }),
    task("kid", "2026-12-07T00:00:00Z", "2026-12-18T00:00:00Z"),
    task("adhoc", "2026-12-14T15:00:00Z", "2026-12-16T15:00:00Z"),
    task("undated", null, null),
  ];
  const plan = {
    ...emptyPlan(),
    sprints: [
      { id: "s1", name: "Sprint", start: "2026-12-01", end: "2027-01-31" },
    ],
    membership: { theme: "s1" },
  };

  it("nests sub-tasks, puts members in their Sprint and counts undated tasks", () => {
    const m = buildModel({
      ...base,
      tasks,
      relations: [sub("theme", "kid")],
      plan,
      workOf: (id) => (id === "kid" ? "調査" : null),
    });
    const sprint = need(m.frames[0]);
    const theme = need(sprint.items[0]);
    expect(sprint.items.map((i) => i.id)).toEqual(["theme"]);
    expect(theme.assigneeId).toBe("u1");
    expect(theme.kids.map((k) => [k.id, k.work, k.lane])).toEqual([
      ["kid", "調査", 0],
    ]);
    expect(m.loose.map((i) => i.id)).toEqual(["adhoc"]);
    expect(need(m.loose[0]).start).toBe(dayFromYmd("2026-12-15"));
    expect(m.undated).toBe(1);
    expect(allBars(m).map((b) => b.id)).toEqual(["theme", "kid", "adhoc"]);
  });

  it("gives each item its own row in saved order, and sub-tasks their lanes", () => {
    const m = buildModel({
      ...base,
      tasks: [
        task("a", "2026-12-01T00:00:00Z", "2026-12-05T00:00:00Z"),
        task("b", "2026-12-08T00:00:00Z", "2026-12-09T00:00:00Z"),
        task("c", "2026-12-02T00:00:00Z", "2026-12-03T00:00:00Z"),
        task("k1", "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z"),
        task("k2", "2026-12-04T00:00:00Z", "2026-12-05T00:00:00Z"),
        // Made on the board: no saved row, so after the others.
        task("d", "2026-11-01T00:00:00Z", "2026-11-02T00:00:00Z"),
      ],
      relations: [sub("a", "k1"), sub("a", "k2")],
      plan: {
        ...emptyPlan(),
        // a and b shared a row when rows could be shared; a starts first.
        rows: { b: 0, a: 0, c: 4 },
        lanes: { k1: 1, k2: 1 },
      },
    });
    expect(m.loose.map((i) => [i.id, i.row])).toEqual([
      ["a", 0],
      ["b", 1],
      ["c", 2],
      ["d", 3],
    ]);
    expect(m.looseRows).toBe(4);
    const a = need(m.loose[0]);
    expect(a.kids.map((k) => [k.id, k.lane])).toEqual([
      ["k1", 0],
      ["k2", 0],
    ]);
    expect(a.lanes).toBe(1);
    expect(arrangementOf(m)).toEqual({
      membership: {},
      rows: { a: 0, b: 1, c: 2, d: 3 },
      lanes: { k1: 0, k2: 0 },
    });
  });

  it("reads rows from an old row order", () => {
    const m = buildModel({
      ...base,
      tasks: [
        task("a", "2026-12-01T00:00:00Z", "2026-12-05T00:00:00Z"),
        task("b", "2026-12-02T00:00:00Z", "2026-12-04T00:00:00Z"),
      ],
      relations: [],
      plan: normalizePlan({ order: ["b", "a"] }),
    });
    expect(m.loose.map((i) => [i.id, i.row])).toEqual([
      ["b", 0],
      ["a", 1],
    ]);
  });
});

describe("buildModel edge cases", () => {
  it("ignores other relations and links to undated tasks", () => {
    const m = buildModel({
      ...base,
      tasks: [
        task("a", "2026-12-01T00:00:00Z", "2026-12-05T00:00:00Z"),
        task("b", "2026-12-06T00:00:00Z", "2026-12-04T00:00:00Z"),
        task("u", null, null),
      ],
      relations: [
        {
          id: "r",
          sourceTaskId: "a",
          targetTaskId: "b",
          relationType: "related",
        },
        sub("a", "u"),
      ],
      plan: emptyPlan(),
    });
    expect(m.loose.map((i) => [i.id, i.kids.length, i.row])).toEqual([
      ["a", 0, 0],
      ["b", 0, 1],
    ]);
  });

  it("shows a grandchild as its own row and sorts Sprints by start", () => {
    const m = buildModel({
      ...base,
      tasks: [
        task("a", "2026-12-01T00:00:00Z", "2026-12-20T00:00:00Z"),
        task("late", "2026-12-10T00:00:00Z", "2026-12-12T00:00:00Z"),
        task("early", "2026-12-02T00:00:00Z", "2026-12-03T00:00:00Z"),
        task("grand", "2026-12-11T00:00:00Z", "2026-12-11T00:00:00Z"),
        task("c", "2026-11-01T00:00:00Z", "2026-11-02T00:00:00Z"),
      ],
      relations: [sub("a", "late"), sub("a", "early"), sub("late", "grand")],
      plan: {
        ...emptyPlan(),
        sprints: [
          { id: "s2", name: "S2", start: "2027-01-01", end: "2027-01-31" },
          { id: "s1", name: "S1", start: "2026-12-01", end: "2026-12-31" },
        ],
        membership: { c: "s2" },
      },
    });
    expect(m.frames.map((f) => [f.id, f.rows])).toEqual([
      ["s1", 0],
      ["s2", 1],
    ]);
    const a = need(m.loose.find((i) => i.id === "a"));
    // Sub-tasks that do not overlap share the first lane.
    expect(a.kids.map((k) => [k.id, k.lane])).toEqual([
      ["early", 0],
      ["late", 0],
    ]);
    expect(m.loose.map((i) => i.id)).toEqual(["a", "grand"]);
    expect(arrangementOf(m).membership).toEqual({ c: "s2" });
  });
});
