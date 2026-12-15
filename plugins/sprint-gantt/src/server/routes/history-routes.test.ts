import { beforeEach, describe, expect, it } from "vite-plus/test";
import { logDueDateChanges } from "../due-date-log.js";
import { fakeKaneo, WORKSPACE } from "../fake-kaneo.js";
import { tokyoDay } from "../history-store.js";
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
    expect(entry.plan.after.sprints).toHaveLength(1);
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
