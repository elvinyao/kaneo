import type { PluginTask } from "@kaneo/plugin-sdk/web";
import { describe, expect, it } from "vite-plus/test";
import { withSubtasks } from "./with-subtasks.js";

const task = (id: string): PluginTask => ({
  id,
  projectId: "p",
  number: 1,
  title: id,
  description: null,
  status: "to-do",
  priority: null,
  assigneeId: null,
  assigneeName: null,
  startDate: null,
  dueDate: null,
});
const sub = (parent: string, kid: string) => ({
  id: `${parent}:${kid}`,
  sourceTaskId: parent,
  targetTaskId: kid,
  relationType: "subtask",
});

describe("withSubtasks", () => {
  const all = ["theme", "kid", "other", "otherKid"].map(task);
  const relations = [sub("theme", "kid"), sub("other", "otherKid")];

  it("adds the hidden sub-tasks of shown parents only", () => {
    const ids = withSubtasks([task("theme")], all, relations).map((t) => t.id);
    expect(ids).toEqual(["theme", "kid"]);
  });

  it("does not repeat sub-tasks that are already shown", () => {
    const ids = withSubtasks([task("theme"), task("kid")], all, relations).map(
      (t) => t.id,
    );
    expect(ids).toEqual(["theme", "kid"]);
  });
});
