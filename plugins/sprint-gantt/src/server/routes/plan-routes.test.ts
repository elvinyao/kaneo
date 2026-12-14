import { beforeEach, describe, expect, it } from "vite-plus/test";
import { fakeKaneo } from "../fake-kaneo.js";
import { registerRoutes } from "./index.js";

const P = "/projects/p1";
const sprint = { name: "S1", start: "2026-12-01", end: "2027-01-31" };

let k: ReturnType<typeof fakeKaneo>;
beforeEach(() => {
  k = fakeKaneo();
  registerRoutes(k.kaneo);
});

describe("plan routes", () => {
  it("lets viewers read and refuses their changes", async () => {
    expect((await k.call(null, "GET", `${P}/plan`)).status).toBe(401);
    const read = await k.call("viewer", "GET", `${P}/plan`);
    expect(read.status).toBe(200);
    expect(read.body.rev).toBe(0);
    const write = await k.call("viewer", "POST", `${P}/sprints`, {
      ...sprint,
      rev: 0,
    });
    expect(write.status).toBe(403);
  });

  it("bumps the revision and refuses a stale one with the current plan", async () => {
    const first = await k.call("member", "POST", `${P}/sprints`, {
      ...sprint,
      rev: 0,
    });
    expect(first.status).toBe(201);
    expect(first.body.rev).toBe(1);
    const stale = await k.call("member", "POST", `${P}/sprints`, {
      ...sprint,
      rev: 0,
    });
    expect(stale.status).toBe(409);
    expect(stale.body.plan.sprints).toHaveLength(1);
  });

  it("lets only one of two simultaneous changes through", async () => {
    const results = await Promise.all([
      k.call("member", "POST", `${P}/sprints`, { ...sprint, rev: 0 }),
      k.call("member", "POST", `${P}/sprints`, { ...sprint, rev: 0 }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it("rejects a Sprint that ends before it starts", async () => {
    const r = await k.call("member", "POST", `${P}/sprints`, {
      name: "x",
      start: "2027-02-01",
      end: "2027-01-01",
      rev: 0,
    });
    expect(r.status).toBe(400);
  });

  it("moves a task into a Sprint and reorders in one change", async () => {
    const plan = (
      await k.call("member", "POST", `${P}/sprints`, { ...sprint, rev: 0 })
    ).body;
    const id = plan.sprints[0].id;
    const unknown = await k.call("member", "PUT", `${P}/membership/t1`, {
      rev: 1,
      sprintId: "nope",
    });
    expect(unknown.status).toBe(404);
    const moved = await k.call("member", "PUT", `${P}/membership/t1`, {
      rev: 1,
      sprintId: id,
      order: ["t1", "t2"],
    });
    expect(moved.body).toMatchObject({
      rev: 2,
      membership: { t1: id },
      order: ["t1", "t2"],
    });
    const removed = await k.call(
      "member",
      "DELETE",
      `${P}/sprints/${id}?rev=2`,
    );
    expect(removed.body).toMatchObject({ rev: 3, sprints: [], membership: {} });
  });

  it("keeps the status mapping for admins", async () => {
    const body = { rev: 0, groups: { "to-do": "todo", canceled: "canceled" } };
    expect(
      (await k.call("member", "PUT", `${P}/status-groups`, body)).status,
    ).toBe(403);
    const r = await k.call("owner", "PUT", `${P}/status-groups`, body);
    expect(r.body.statusGroups).toEqual(body.groups);
  });

  it("reads a plan saved before revisions existed", async () => {
    await k.storage.set("plan:p1", {
      sprints: [],
      membership: { a: "s" },
      order: [],
    });
    const r = await k.call("viewer", "GET", `${P}/plan`);
    expect(r.body).toMatchObject({
      rev: 0,
      statusGroups: {},
      membership: { a: "s" },
    });
  });

  it("restores Sprints from a version for admins only", async () => {
    await k.call("member", "POST", `${P}/sprints`, { ...sprint, rev: 0 });
    const version = (
      await k.call("member", "POST", `${P}/versions`, { name: "v", tasks: {} })
    ).body;
    const id = (await k.call("viewer", "GET", `${P}/plan`)).body.sprints[0].id;
    await k.call("member", "DELETE", `${P}/sprints/${id}?rev=1`);
    const body = { rev: 2, versionId: version.id };
    expect(
      (await k.call("member", "POST", `${P}/plan/restore`, body)).status,
    ).toBe(403);
    const r = await k.call("owner", "POST", `${P}/plan/restore`, body);
    expect(r.body.sprints.map((s: { name: string }) => s.name)).toEqual(["S1"]);
    expect(r.body.rev).toBe(3);
  });

  it("refuses bodies that do not parse, on every write", async () => {
    const writes: [string, string][] = [
      ["POST", `${P}/sprints`],
      ["PUT", `${P}/sprints/s1`],
      ["DELETE", `${P}/sprints/s1`],
      ["PUT", `${P}/membership/t1`],
      ["PUT", `${P}/order`],
      ["PUT", `${P}/status-groups`],
      ["POST", `${P}/plan/restore`],
    ];
    for (const [method, path] of writes) {
      const r = await k.call("owner", method, path, { rev: "x" });
      expect([method, path, r.status]).toEqual([method, path, 400]);
    }
    const raw = await k.kaneo.routes.request(`${P}/order`, {
      method: "PUT",
      headers: { "x-role": "member", "content-type": "application/json" },
      body: "{not json",
    });
    expect(raw.status).toBe(400);
  });

  it("answers 404 for a Sprint or version that is gone", async () => {
    expect(
      (
        await k.call("member", "PUT", `${P}/sprints/gone`, {
          ...sprint,
          rev: 0,
        })
      ).status,
    ).toBe(404);
    expect(
      (await k.call("member", "DELETE", `${P}/sprints/gone?rev=0`)).status,
    ).toBe(404);
    expect(
      (
        await k.call("owner", "POST", `${P}/plan/restore`, {
          rev: 0,
          versionId: "gone",
        })
      ).status,
    ).toBe(404);
  });

  it("renames one Sprint and leaves the others", async () => {
    await k.call("member", "POST", `${P}/sprints`, { ...sprint, rev: 0 });
    const two = await k.call("member", "POST", `${P}/sprints`, {
      name: "S2",
      start: "2027-02-01",
      end: "2027-02-28",
      rev: 1,
    });
    const [first, second] = two.body.sprints;
    const r = await k.call("member", "PUT", `${P}/sprints/${second.id}`, {
      name: "S2 renamed",
      start: "2027-02-01",
      end: "2027-02-28",
      rev: 2,
    });
    expect(r.body.sprints).toEqual([
      first,
      {
        id: second.id,
        name: "S2 renamed",
        start: "2027-02-01",
        end: "2027-02-28",
      },
    ]);
  });

  it("takes a task out of its Sprint and keeps the order when none is sent", async () => {
    const id = (
      await k.call("member", "POST", `${P}/sprints`, { ...sprint, rev: 0 })
    ).body.sprints[0].id;
    await k.call("member", "PUT", `${P}/order`, {
      rev: 1,
      order: ["t2", "t1"],
    });
    await k.call("member", "PUT", `${P}/membership/t1`, {
      rev: 2,
      sprintId: id,
    });
    const out = await k.call("member", "PUT", `${P}/membership/t1`, {
      rev: 3,
      sprintId: null,
    });
    expect(out.body).toMatchObject({ membership: {}, order: ["t2", "t1"] });
  });
});
