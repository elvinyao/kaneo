import { describe, expect, it } from "vite-plus/test";
import { dayFromIso, dayFromYmd as d } from "../shared/day.js";
import type { Version } from "../shared/history.js";
import { emptyPlan } from "../shared/plan.js";
import {
  describeChanges,
  describeParents,
  snapshotOf,
  versionParentChanges,
  versionRelations,
  versionTasks,
} from "./history-changes.js";
import type { Model } from "./model.js";
import { frame, item, kid, model as build } from "./test-model.js";

const T = (id: string) => ({ title: id.toUpperCase() });
const model = (kidEnd: string): Model =>
  build(
    [],
    [
      item("p", d("2026-12-01"), d("2026-12-31"), {
        ...T("p"),
        kids: [kid("k", d("2026-12-02"), d(kidEnd), 0, T("k"))],
      }),
    ],
  );

describe("history helpers", () => {
  it("describes only the tasks whose dates changed", () => {
    expect(describeChanges(model("2026-12-05"), model("2026-12-09"))).toEqual([
      {
        id: "k",
        title: "K",
        from: { start: "2026-12-02", end: "2026-12-05" },
        to: { start: "2026-12-02", end: "2026-12-09" },
      },
    ]);
  });

  it("describes parent changes, keeping titles from before when a task disappears", () => {
    const before = model("2026-12-05");
    const after = build(
      [],
      [
        item("p", d("2026-12-01"), d("2026-12-31"), T("p")),
        item("k", d("2026-12-02"), d("2026-12-05"), T("k")),
      ],
    );
    expect(describeParents(before, after)).toEqual([
      { id: "k", title: "K", from: { id: "p", title: "P" }, to: null },
    ]);
    expect(describeParents(after, before)).toEqual([
      { id: "k", title: "K", from: null, to: { id: "p", title: "P" } },
    ]);
    expect(describeParents(before, build([], []))).toEqual([
      { id: "k", title: "K", from: { id: "p", title: "P" }, to: null },
    ]);
  });

  it("snapshots dated tasks and draws them back on Tokyo days", () => {
    const tasks = snapshotOf(model("2026-12-05"));
    expect(tasks.k).toEqual({
      title: "K",
      start: "2026-12-02",
      end: "2026-12-05",
    });
    const version: Version = {
      id: "v",
      kind: "named",
      name: "v",
      at: "",
      userId: null,
      tasks,
      plan: emptyPlan(),
    };
    const [p] = versionTasks(version, [], "proj");
    expect(p && dayFromIso(p.startDate)).toBe(d("2026-12-01"));
    expect(p?.title).toBe("P");
  });
});

describe("history helpers across Sprints", () => {
  it("covers bars in Sprints, new tasks, and today's details of live tasks", () => {
    const inSprint = build([
      frame("s", d("2026-12-01"), d("2026-12-31"), [
        item("t", d("2026-12-01"), d("2026-12-02"), T("t")),
      ]),
    ]);
    expect(describeChanges({ ...inSprint, frames: [] }, inSprint)).toEqual([
      {
        id: "t",
        title: "T",
        from: null,
        to: { start: "2026-12-01", end: "2026-12-02" },
      },
    ]);
    const version: Version = {
      id: "v",
      kind: "daily",
      name: null,
      at: "",
      userId: null,
      tasks: snapshotOf(inSprint),
      plan: emptyPlan(),
    };
    const live = {
      id: "t",
      projectId: "proj",
      number: 7,
      title: "Renamed",
      description: null,
      status: "done",
      priority: "high",
      assigneeId: "u1",
      assigneeName: "Sato",
      startDate: null,
      dueDate: null,
    };
    expect(versionTasks(version, [live], "proj")[0]).toMatchObject({
      number: 7,
      title: "T",
      status: "done",
      priority: "high",
      assigneeName: "Sato",
    });
  });

  it("restores saved parent links and falls back to live links on older versions", () => {
    const live = model("2026-12-05");
    const liveRel = [
      {
        id: "r1",
        sourceTaskId: "p",
        targetTaskId: "k",
        relationType: "subtask",
      },
    ];
    const legacy: Version = {
      id: "v0",
      kind: "named",
      name: "v0",
      at: "",
      userId: null,
      tasks: snapshotOf(live),
      plan: emptyPlan(),
    };
    expect(versionRelations(legacy, liveRel)).toEqual(liveRel);
    expect(versionParentChanges(legacy, live)).toEqual([]);

    const saved: Version = {
      ...legacy,
      parents: { k: "gone" },
      tasks: {
        ...snapshotOf(live),
        deleted: { title: "Del", start: "2026-12-01", end: "2026-12-02" },
      },
    };
    expect(versionRelations(saved, liveRel)).toEqual([
      {
        id: "gone:k",
        sourceTaskId: "gone",
        targetTaskId: "k",
        relationType: "subtask",
      },
    ]);
    // Parent "gone" no longer exists, so k becomes top-level; p is unchanged.
    expect(versionParentChanges(saved, live)).toEqual([
      { id: "k", title: "K", from: { id: "p", title: "P" }, to: null },
    ]);
    const same: Version = { ...legacy, parents: { k: "p" } };
    expect(versionParentChanges(same, live)).toEqual([]);
    const relink: Version = {
      ...legacy,
      parents: { k: "p" },
      tasks: snapshotOf(live),
    };
    const flat = build(
      [],
      [
        item("p", d("2026-12-01"), d("2026-12-31"), T("p")),
        item("k", d("2026-12-02"), d("2026-12-05"), T("k")),
      ],
    );
    expect(versionParentChanges(relink, flat)).toEqual([
      { id: "k", title: "K", from: null, to: { id: "p", title: "P" } },
    ]);
  });
});
