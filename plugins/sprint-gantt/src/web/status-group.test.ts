import type { PluginProjectColumn } from "@kaneo/plugin-sdk/web";
import { describe, expect, it } from "vite-plus/test";
import { guessGroup, statusGroupOf } from "./status-group.js";

const column = (
  slug: string,
  name: string,
  isFinal = false,
): PluginProjectColumn => ({ id: slug, slug, name, isFinal });

describe("guessGroup", () => {
  it("reads the group from the column's name or slug", () => {
    expect(guessGroup(column("to-do", "To Do"))).toBe("todo");
    expect(guessGroup(column("in-progress", "In Progress"))).toBe("doing");
    expect(guessGroup(column("in-review", "In Review"))).toBe("doing");
    expect(guessGroup(column("c1", "進行中"))).toBe("doing");
    expect(guessGroup(column("done", "Done", true))).toBe("done");
  });

  it("treats a cancelled column as canceled even when it is final", () => {
    expect(guessGroup(column("canceled", "Canceled", true))).toBe("canceled");
    expect(guessGroup(column("c2", "中止", true))).toBe("canceled");
  });
});

describe("statusGroupOf", () => {
  const columns = [
    column("to-do", "To Do"),
    column("in-review", "In Review"),
    column("done", "Done", true),
  ];

  it("prefers the admin's mapping and guesses the rest", () => {
    const groupOf = statusGroupOf(columns, { "in-review": "todo" });
    expect(groupOf("in-review")).toBe("todo");
    expect(groupOf("done")).toBe("done");
  });

  it("falls back to todo for a status with no column", () => {
    expect(statusGroupOf(columns, {})("gone")).toBe("todo");
  });
});
