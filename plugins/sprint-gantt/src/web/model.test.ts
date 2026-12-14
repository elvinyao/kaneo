import type { PluginTask } from "@kaneo/plugin-sdk/web";
import { describe, expect, it } from "vite-plus/test";
import { dayFromYmd } from "../shared/day.js";
import { emptyPlan } from "../shared/plan.js";
import { assignLanes } from "./lanes.js";
import { buildModel } from "./model.js";

const task = (
  id: string,
  start: string | null,
  due: string | null,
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
});

const sub = (parent: string, kid: string) => ({
  sourceTaskId: parent,
  targetTaskId: kid,
  relationType: "subtask",
});

function need<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("missing fixture");
  return value;
}

describe("buildModel", () => {
  const tasks = [
    task("theme", "2026-12-07T00:00:00Z", "2027-01-29T00:00:00Z"),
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
    order: ["adhoc", "theme"],
  };

  it("nests sub-tasks, puts members in their Sprint and counts undated tasks", () => {
    const m = buildModel({
      tasks,
      relations: [sub("theme", "kid")],
      plan,
      statusOf: () => "todo",
    });
    const sprint = need(m.frames[0]);
    expect(sprint.items.map((i) => i.id)).toEqual(["theme"]);
    expect(need(sprint.items[0]).kids.map((k) => k.id)).toEqual(["kid"]);
    expect(m.loose.map((i) => i.id)).toEqual(["adhoc"]);
    expect(need(m.loose[0]).start).toBe(dayFromYmd("2026-12-15"));
    expect(m.undated).toBe(1);
  });
});

describe("assignLanes", () => {
  it("stacks only overlapping bars", () => {
    const b = (id: string, s: number, e: number) => ({
      id,
      title: id,
      start: s,
      end: e,
      status: "todo" as const,
      assigneeName: null,
    });
    const { laneOf, count } = assignLanes([
      b("a", 1, 3),
      b("b", 2, 5),
      b("c", 4, 6),
    ]);
    expect(count).toBe(2);
    expect([laneOf.get("a"), laneOf.get("b"), laneOf.get("c")]).toEqual([
      0, 1, 0,
    ]);
  });
});
