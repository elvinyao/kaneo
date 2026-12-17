import { describe, expect, it } from "vite-plus/test";
import type { ChangeEntry } from "../shared/history.js";
import { groupEntries } from "./history-group.js";

const at = (seconds: number) =>
  new Date(Date.UTC(2026, 11, 15, 3, 0, seconds)).toISOString();
const span = (start: string, end: string) => ({ start, end });
const entry = (
  id: string,
  seconds: number,
  rest: Partial<ChangeEntry> = {},
): ChangeEntry => ({
  id,
  at: at(seconds),
  userId: "u1",
  reason: "drag",
  tasks: [],
  ...rest,
});
const task = (from: string, to: string) => ({
  id: "a",
  title: "a",
  from: span(from, from),
  to: span(to, to),
});

describe("groupEntries", () => {
  it("merges one person's edits within a minute into one, first from and last to", () => {
    const row = (from: number, to: number) => ({ rows: { a: { from, to } } });
    const merged = groupEntries([
      entry("2", 30, {
        tasks: [task("2026-12-16", "2026-12-17")],
        parents: [
          { id: "k", title: "k", from: { id: "p", title: "p" }, to: null },
        ],
        moved: [
          {
            id: "a",
            title: "a",
            from: { frameId: "s", row: 1 },
            to: { frameId: "s", row: 0 },
          },
        ],
        planDiff: row(1, 2),
      }),
      entry("1", 0, {
        tasks: [task("2026-12-15", "2026-12-16")],
        planDiff: row(0, 1),
      }),
    ]);
    expect(merged).toEqual([
      {
        ...entry("1", 30),
        tasks: [task("2026-12-15", "2026-12-17")],
        parents: [
          { id: "k", title: "k", from: { id: "p", title: "p" }, to: null },
        ],
        moved: [
          {
            id: "a",
            title: "a",
            from: { frameId: "s", row: 1 },
            to: { frameId: "s", row: 0 },
          },
        ],
        planDiff: row(0, 2),
      },
    ]);
  });

  it("keeps apart other people, long pauses, and archiving", () => {
    const one = { tasks: [task("2026-12-15", "2026-12-16")] };
    const archived = [{ id: "a", title: "a", status: "to-do" }];
    const entries = [
      entry("1", 0, one),
      entry("2", 10, { ...one, userId: "u2" }),
      entry("3", 100, { ...one, userId: "u2" }),
      entry("4", 105, { ...one, reason: "restore", userId: "u2" }),
      entry("4b", 110, { reason: "archive", archived }),
      entry("5", 120, { reason: "unarchive", archived }),
    ];
    expect(groupEntries(entries).map((e) => e.id)).toEqual([
      "1",
      "2",
      "3",
      "4",
      "4b",
      "5",
    ]);
    // A shorter window splits what a minute would merge.
    expect(
      groupEntries([entry("1", 0, one), entry("2", 10, one)], 5),
    ).toHaveLength(2);
  });

  it("drops a run that ends where it began", () => {
    const moved = (from: number, to: number) => ({
      moved: [
        {
          id: "a",
          title: "a",
          from: { parentId: "p", lane: from },
          to: { parentId: "p", lane: to },
        },
      ],
    });
    const parent = (from: string | null, to: string | null) => ({
      parents: [
        {
          id: "k",
          title: "k",
          from: from ? { id: from, title: from } : null,
          to: to ? { id: to, title: to } : null,
        },
      ],
    });
    expect(
      groupEntries([
        entry("1", 0, { tasks: [task("2026-12-15", "2026-12-16")] }),
        entry("2", 5, { tasks: [task("2026-12-16", "2026-12-15")] }),
        entry("3", 10, moved(0, 1)),
        entry("4", 15, moved(1, 0)),
        entry("5", 20, parent("p", null)),
        entry("6", 25, parent(null, "p")),
        entry("7", 30, { planDiff: {} }),
        entry("8", 35, { planDiff: { lanes: { k: { from: 0, to: 1 } } } }),
        entry("9", 40, { planDiff: { lanes: { k: { from: 1, to: 0 } } } }),
      ]),
    ).toEqual([]);
  });
});
