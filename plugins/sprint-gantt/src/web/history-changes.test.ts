import { describe, expect, it } from "vite-plus/test";
import { dayFromIso, dayFromYmd as d } from "../shared/day.js";
import type { Version } from "../shared/history.js";
import { emptyPlan } from "../shared/plan.js";
import {
  describeChanges,
  snapshotOf,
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
});
