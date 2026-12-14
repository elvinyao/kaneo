import type { PluginTask } from "@kaneo/plugin-sdk/web";
import { describe, expect, it } from "vite-plus/test";
import { dayFromYmd } from "../shared/day.js";
import { emptyPlan } from "../shared/plan.js";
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

describe("buildModel edge cases", () => {
  const plan = { ...emptyPlan(), order: ["b"] };

  it("ignores other relations and links to undated tasks", () => {
    const m = buildModel({
      tasks: [
        task("a", "2026-12-01T00:00:00Z", "2026-12-05T00:00:00Z"),
        task("b", "2026-12-02T00:00:00Z", "2026-12-04T00:00:00Z"),
        task("u", null, null),
      ],
      relations: [
        { sourceTaskId: "a", targetTaskId: "b", relationType: "related" },
        sub("a", "u"),
      ],
      plan,
      statusOf: () => "todo",
    });
    expect(m.loose.map((i) => [i.id, i.kids.length])).toEqual([
      ["b", 0],
      ["a", 0],
    ]);
  });

  it("shows a grandchild as its own row and sorts sub-tasks and Sprints by start", () => {
    const m = buildModel({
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
      },
      statusOf: () => "todo",
    });
    expect(m.frames.map((f) => f.id)).toEqual(["s1", "s2"]);
    const a = need(m.loose.find((i) => i.id === "a"));
    expect(a.kids.map((k) => k.id)).toEqual(["early", "late"]);
    // Rows with no saved position follow their start date.
    expect(m.loose.map((i) => i.id)).toEqual(["c", "a", "grand"]);
  });
});
