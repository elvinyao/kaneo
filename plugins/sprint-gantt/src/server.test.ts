import { describe, expect, it } from "vite-plus/test";
import server from "./server.js";
import { fakeKaneo, WORKSPACE } from "./server/fake-kaneo.js";
import { tokyoDay } from "./server/history-store.js";

describe("server plugin", () => {
  it("registers the routes and the due date log", async () => {
    const k = fakeKaneo();
    await server.setup(k.kaneo);
    expect((await k.call("viewer", "GET", "/projects/p1/plan")).status).toBe(
      200,
    );
    await k.emit({
      type: "task.due_date_changed",
      workspaceId: WORKSPACE,
      projectId: "p1",
      taskId: "t1",
      actorId: "user-member",
      from: null,
      to: "2026-12-17T15:00:00.000Z",
    });
    const day = await k.call(
      "viewer",
      "GET",
      `/projects/p1/history/${tokyoDay()}`,
    );
    expect(day.body[0].tasks[0].from).toEqual({ start: null, end: null });
  });
});
