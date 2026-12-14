import { describe, expect, it } from "vite-plus/test";
import { dayFromIso, dayFromYmd as d } from "../shared/day.js";
import type { Version } from "../shared/history.js";
import { emptyPlan } from "../shared/plan.js";
import {
  describeChanges,
  snapshotOf,
  versionTasks,
} from "./history-changes.js";
import type { Bar, Model } from "./model.js";

const bar = (id: string, start: string, end: string): Bar => ({
  id,
  title: id.toUpperCase(),
  start: d(start),
  end: d(end),
  status: "todo",
  assigneeName: null,
});
const model = (kidEnd: string): Model => ({
  frames: [],
  loose: [
    {
      ...bar("p", "2026-12-01", "2026-12-31"),
      kids: [bar("k", "2026-12-02", kidEnd)],
    },
  ],
  undated: 0,
});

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
