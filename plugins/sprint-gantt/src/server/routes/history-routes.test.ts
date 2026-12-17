import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { logDueDateChanges } from "../due-date-log.js";
import { fakeKaneo, WORKSPACE } from "../fake-kaneo.js";
import { tokyoDay } from "../log-keys.js";
import { registerRoutes } from "./index.js";

const P = "/projects/p1";
const dueEvent = (to: string) =>
  ({
    type: "task.due_date_changed",
    workspaceId: WORKSPACE,
    projectId: "p1",
    taskId: "t1",
    actorId: "user-member",
    from: "2026-12-17T15:00:00.000Z",
    to,
  }) as const;
const drag = {
  reason: "drag",
  tasks: [
    {
      id: "t1",
      title: "Task",
      from: { start: "2026-12-14", end: "2026-12-18" },
      to: { start: "2026-12-15", end: "2026-12-19" },
    },
  ],
};

let k: ReturnType<typeof fakeKaneo>;
const today = () => k.call("viewer", "GET", `${P}/history/${tokyoDay()}`);
beforeEach(() => {
  k = fakeKaneo();
  registerRoutes(k.kaneo);
  logDueDateChanges(k.kaneo);
});

describe("history", () => {
  it("logs plan changes under today's date", async () => {
    await k.call("owner", "POST", `${P}/sprints`, {
      name: "S",
      start: "2026-12-01",
      end: "2026-12-31",
      rev: 0,
    });
    expect((await k.call("viewer", "GET", `${P}/history`)).body).toEqual([
      tokyoDay(),
    ]);
    const [entry] = (await today()).body;
    expect(entry).toMatchObject({ reason: "plan", userId: "user-owner" });
    expect(Object.values(entry.planDiff.sprints)).toMatchObject([
      { from: null, to: { name: "S" } },
    ]);
  });

  it("does not log or bump the revision when a save changes nothing", async () => {
    const created = await k.call("owner", "POST", `${P}/sprints`, {
      name: "S",
      start: "2026-12-01",
      end: "2026-12-31",
      rev: 0,
    });
    const id = created.body.sprints[0].id;
    const again = await k.call("owner", "PUT", `${P}/sprints/${id}`, {
      end: "2026-12-31",
      start: "2026-12-01",
      name: "S",
      rev: 1,
    });
    expect(again.status).toBe(200);
    expect(again.body.rev).toBe(1);
    expect((await today()).body).toHaveLength(1);
  });

  it("keeps one entry when a gantt drag also triggers Kaneo's due date event", async () => {
    await k.emit(dueEvent("2026-12-18T15:00:00.000Z"));
    expect(
      (await today()).body.map((e: { reason: string }) => e.reason),
    ).toEqual(["dueDate"]);
    await k.call("member", "POST", `${P}/history`, drag);
    expect(
      (await today()).body.map((e: { reason: string }) => e.reason),
    ).toEqual(["drag"]);
    await k.emit(dueEvent("2026-12-18T15:00:00.000Z"));
    expect((await today()).body).toHaveLength(1);
  });

  it("still logs a due date change made elsewhere", async () => {
    await k.call("member", "POST", `${P}/history`, drag);
    await k.emit(dueEvent("2026-12-25T15:00:00.000Z"));
    const entries = (await today()).body;
    expect(entries).toHaveLength(2);
    expect(
      entries.find((e: { reason: string }) => e.reason === "dueDate").tasks[0]
        .to,
    ).toEqual({
      start: null,
      end: "2026-12-26",
    });
  });

  it("does not take plan entries from the browser, or changes from viewers", async () => {
    const plan = { reason: "plan", tasks: drag.tasks };
    expect((await k.call("member", "POST", `${P}/history`, plan)).status).toBe(
      400,
    );
    expect((await k.call("viewer", "POST", `${P}/history`, drag)).status).toBe(
      403,
    );
  });

  it("saves one daily snapshot a day and any number of named versions", async () => {
    const tasks = {
      t1: { title: "Task", start: "2026-12-01", end: "2026-12-05" },
    };
    const first = await k.call("member", "PUT", `${P}/versions/daily`, {
      tasks,
    });
    const second = await k.call("member", "PUT", `${P}/versions/daily`, {
      tasks,
    });
    expect([first.body.created, second.body.created]).toEqual([true, false]);
    expect(
      (
        await k.call("member", "POST", `${P}/versions`, {
          name: "Before review",
          tasks,
        })
      ).status,
    ).toBe(403);
    const named = await k.call("owner", "POST", `${P}/versions`, {
      name: "Before review",
      tasks,
      parents: { k1: "t1" },
    });
    expect(named.status).toBe(201);
    const list = (await k.call("viewer", "GET", `${P}/versions`)).body;
    expect(list.map((v: { kind: string }) => v.kind)).toEqual([
      "daily",
      "named",
    ]);
    const full = await k.call(
      "viewer",
      "GET",
      `${P}/versions/${named.body.id}`,
    );
    expect(full.body).toMatchObject({
      name: "Before review",
      tasks,
      parents: { k1: "t1" },
      plan: { rev: 0 },
    });
  });

  it("starts with no days and no versions", async () => {
    expect((await k.call("viewer", "GET", `${P}/history`)).body).toEqual([]);
    expect((await k.call("viewer", "GET", `${P}/versions`)).body).toEqual([]);
  });

  it("refuses a malformed day, snapshot or version name", async () => {
    expect(
      (await k.call("viewer", "GET", `${P}/history/yesterday`)).status,
    ).toBe(400);
    expect(
      (await k.call("member", "PUT", `${P}/versions/daily`, { tasks: 1 }))
        .status,
    ).toBe(400);
    expect(
      (await k.call("owner", "POST", `${P}/versions`, { name: "", tasks: {} }))
        .status,
    ).toBe(400);
  });

  it("answers 404 for a version that does not exist", async () => {
    expect((await k.call("viewer", "GET", `${P}/versions/gone`)).status).toBe(
      404,
    );
  });

  it("logs parent-only changes and rejects an entry with nothing changed", async () => {
    expect(
      (
        await k.call("owner", "POST", `${P}/history`, {
          reason: "parent",
          tasks: [],
        })
      ).status,
    ).toBe(400);
    const saved = await k.call("owner", "POST", `${P}/history`, {
      reason: "parent",
      tasks: [],
      parents: [
        {
          id: "k1",
          title: "Kid",
          from: null,
          to: { id: "p1", title: "Parent" },
        },
      ],
    });
    expect(saved.status).toBe(201);
    expect((await today()).body[0]).toMatchObject({
      reason: "parent",
      parents: [{ id: "k1", from: null, to: { id: "p1", title: "Parent" } }],
    });
  });

  it("logs a due date that was cleared", async () => {
    await k.emit({ ...dueEvent("2026-12-18T15:00:00.000Z"), to: null });
    const [entry] = (await today()).body;
    expect(entry.tasks[0].to).toEqual({ start: null, end: null });
  });
});

describe("history at scale", () => {
  const DAY = "2026-12-15";
  const day = () => k.call("viewer", "GET", `${P}/history/${DAY}`);
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns every entry of a day with more than 1000", async () => {
    // Tokyo 2026-12-15 starts at 2026-12-14T15:00Z.
    const hours = ["2026-12-14T15", "2026-12-15T00", "2026-12-15T14"];
    for (const [h, hour] of hours.entries()) {
      for (let i = 0; i < 500; i++) {
        const at = `${hour}:${String(i % 60).padStart(2, "0")}:${String(Math.floor(i / 60)).padStart(2, "0")}.000Z`;
        const id = `${at}-${String(h * 500 + i).padStart(8, "0")}`;
        await k.storage.set(`log:p1:${DAY}:${id}`, {
          id,
          at,
          userId: "user-member",
          ...drag,
        });
      }
    }
    const res = await day();
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1500);
  });

  it("logs only the rows that moved, however large the plan", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T03:00:00Z"));
    const plan = await k.call("owner", "POST", `${P}/sprints`, {
      name: "S",
      start: "2026-12-01",
      end: "2026-12-31",
      rev: 0,
    });
    const sprintId = plan.body.sprints[0].id;
    const ids = Array.from(
      { length: 3000 },
      (_, i) => `task-${String(i).padStart(4, "0")}`,
    );
    const membership = Object.fromEntries(ids.map((id) => [id, sprintId]));
    const rows = Object.fromEntries(ids.map((id, i) => [id, i]));
    vi.setSystemTime(new Date("2026-12-15T03:01:00Z"));
    const placed = await k.call("owner", "PUT", `${P}/arrangement`, {
      rev: 1,
      membership,
      rows,
      lanes: {},
    });
    expect(placed.status).toBe(200);
    // Swap two neighbouring rows.
    vi.setSystemTime(new Date("2026-12-15T03:02:00Z"));
    const moved = await k.call("owner", "PUT", `${P}/arrangement`, {
      rev: 2,
      membership,
      rows: { ...rows, "task-0001": 2, "task-0002": 1 },
      lanes: {},
    });
    expect(moved.status).toBe(200);
    const entry = (await day()).body.at(-1);
    expect(entry.at).toBe("2026-12-15T03:02:00.000Z");
    expect(JSON.stringify(entry).length).toBeLessThan(2048);
    expect(Object.keys(entry)).not.toContain("plan");
    expect(entry.planDiff).toEqual({
      rows: {
        "task-0001": { from: 1, to: 2 },
        "task-0002": { from: 2, to: 1 },
      },
    });
  });

  it("reads an entry saved with whole plans as the change between them", async () => {
    const at = "2026-12-15T03:00:00.000Z";
    const id = `${at}-00000001`;
    await k.storage.set(`log:p1:${DAY}:${id}`, {
      id,
      at,
      userId: "user-owner",
      reason: "plan",
      tasks: [],
      // Saved before rows existed: a row order on one side, rows on the other.
      plan: { before: { order: ["x", "y"] }, after: { rows: { y: 0, x: 1 } } },
    });
    const [entry] = (await day()).body;
    expect(Object.keys(entry)).not.toContain("plan");
    expect(entry.planDiff).toEqual({
      rows: { x: { from: 0, to: 1 }, y: { from: 1, to: 0 } },
    });
  });
});
