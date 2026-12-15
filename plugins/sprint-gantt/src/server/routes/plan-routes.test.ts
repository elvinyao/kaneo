import { beforeEach, describe, expect, it } from "vite-plus/test";
import { fakeKaneo } from "../fake-kaneo.js";
import { registerRoutes } from "./index.js";

const P = "/projects/p1";
const sprint = { name: "S1", start: "2026-12-01", end: "2027-01-31" };
const arrangement = (rev: number, membership: Record<string, string> = {}) => ({
  rev,
  membership,
  rows: { t1: 0, t2: 0 },
  lanes: { k1: 1 },
});

let k: ReturnType<typeof fakeKaneo>;
beforeEach(() => {
  k = fakeKaneo();
  registerRoutes(k.kaneo);
});

describe("plan routes", () => {
  it("lets viewers and members read and refuses their changes", async () => {
    expect((await k.call(null, "GET", `${P}/plan`)).status).toBe(401);
    const read = await k.call("viewer", "GET", `${P}/plan`);
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({ rev: 0, rows: {}, lanes: {} });
    for (const role of ["viewer", "member"] as const) {
      const write = await k.call(role, "POST", `${P}/sprints`, {
        ...sprint,
        rev: 0,
      });
      expect([role, write.status]).toEqual([role, 403]);
    }
  });

  it("bumps the revision and refuses a stale one with the current plan", async () => {
    const first = await k.call("owner", "POST", `${P}/sprints`, {
      ...sprint,
      rev: 0,
    });
    expect(first.status).toBe(201);
    expect(first.body.rev).toBe(1);
    const stale = await k.call("owner", "POST", `${P}/sprints`, {
      ...sprint,
      rev: 0,
    });
    expect(stale.status).toBe(409);
    expect(stale.body.plan.sprints).toHaveLength(1);
  });

  it("lets only one of two simultaneous changes through", async () => {
    const results = await Promise.all([
      k.call("owner", "POST", `${P}/sprints`, { ...sprint, rev: 0 }),
      k.call("owner", "POST", `${P}/sprints`, { ...sprint, rev: 0 }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it("rejects a Sprint that ends before it starts", async () => {
    const r = await k.call("owner", "POST", `${P}/sprints`, {
      name: "x",
      start: "2027-02-01",
      end: "2027-01-01",
      rev: 0,
    });
    expect(r.status).toBe(400);
  });

  it("saves Sprints, rows and lanes together, for admins only", async () => {
    const plan = (
      await k.call("owner", "POST", `${P}/sprints`, { ...sprint, rev: 0 })
    ).body;
    const id = plan.sprints[0].id;
    expect(
      (await k.call("member", "PUT", `${P}/arrangement`, arrangement(1)))
        .status,
    ).toBe(403);
    const unknown = await k.call(
      "owner",
      "PUT",
      `${P}/arrangement`,
      arrangement(1, { t1: "nope" }),
    );
    expect(unknown.status).toBe(404);
    const saved = await k.call(
      "owner",
      "PUT",
      `${P}/arrangement`,
      arrangement(1, { t1: id }),
    );
    expect(saved.body).toMatchObject({
      rev: 2,
      membership: { t1: id },
      rows: { t1: 0, t2: 0 },
      lanes: { k1: 1 },
    });
    const removed = await k.call("owner", "DELETE", `${P}/sprints/${id}?rev=2`);
    expect(removed.body).toMatchObject({ rev: 3, sprints: [], membership: {} });
  });

  it("refuses an arrangement with a negative row", async () => {
    const r = await k.call("owner", "PUT", `${P}/arrangement`, {
      ...arrangement(0),
      rows: { t1: -1 },
    });
    expect(r.status).toBe(400);
  });

  it("keeps the status mapping and work colours for admins", async () => {
    const body = { rev: 0, groups: { "to-do": "todo", canceled: "canceled" } };
    expect(
      (await k.call("member", "PUT", `${P}/status-groups`, body)).status,
    ).toBe(403);
    const r = await k.call("owner", "PUT", `${P}/status-groups`, body);
    expect(r.body.statusGroups).toEqual(body.groups);
    const colors = { rev: 1, colors: { 調査: "#8AB4F8" } };
    expect(
      (await k.call("member", "PUT", `${P}/work-colors`, colors)).status,
    ).toBe(403);
    const c = await k.call("owner", "PUT", `${P}/work-colors`, colors);
    expect(c.body.workColors).toEqual(colors.colors);
    const bad = await k.call("owner", "PUT", `${P}/work-colors`, {
      rev: 2,
      colors: { 調査: "blue" },
    });
    expect(bad.status).toBe(400);
  });

  it("reads a plan saved before revisions and rows existed", async () => {
    await k.storage.set("plan:p1", {
      sprints: [],
      membership: { a: "s" },
      order: ["b", "a"],
    });
    const r = await k.call("viewer", "GET", `${P}/plan`);
    expect(r.body).toEqual({
      rev: 0,
      sprints: [],
      membership: { a: "s" },
      rows: { b: 0, a: 1 },
      lanes: {},
      statusGroups: {},
      workColors: {},
    });
  });

  it("restores Sprints and rows from a version for admins only", async () => {
    await k.call("owner", "POST", `${P}/sprints`, { ...sprint, rev: 0 });
    await k.call("owner", "PUT", `${P}/arrangement`, arrangement(1));
    const version = (
      await k.call("owner", "POST", `${P}/versions`, { name: "v", tasks: {} })
    ).body;
    const id = (await k.call("viewer", "GET", `${P}/plan`)).body.sprints[0].id;
    await k.call("owner", "DELETE", `${P}/sprints/${id}?rev=2`);
    await k.call("owner", "PUT", `${P}/arrangement`, {
      rev: 3,
      membership: {},
      rows: {},
      lanes: {},
    });
    const body = { rev: 4, versionId: version.id };
    expect(
      (await k.call("member", "POST", `${P}/plan/restore`, body)).status,
    ).toBe(403);
    const r = await k.call("owner", "POST", `${P}/plan/restore`, body);
    expect(r.body.sprints.map((s: { name: string }) => s.name)).toEqual(["S1"]);
    expect(r.body).toMatchObject({ rev: 5, rows: { t1: 0 }, lanes: { k1: 1 } });
  });

  it("restores a version saved before rows existed", async () => {
    await k.storage.set("version:p1:old", {
      id: "old",
      kind: "named",
      name: "old",
      at: "2026-12-01T00:00:00.000Z",
      userId: null,
      tasks: {},
      plan: { rev: 3, sprints: [], membership: {}, order: ["x", "y"] },
    });
    const r = await k.call("owner", "POST", `${P}/plan/restore`, {
      rev: 0,
      versionId: "old",
    });
    expect(r.body.rows).toEqual({ x: 0, y: 1 });
  });

  it("refuses bodies that do not parse, on every write", async () => {
    const writes: [string, string][] = [
      ["POST", `${P}/sprints`],
      ["PUT", `${P}/sprints/s1`],
      ["DELETE", `${P}/sprints/s1`],
      ["PUT", `${P}/arrangement`],
      ["PUT", `${P}/status-groups`],
      ["PUT", `${P}/work-colors`],
      ["POST", `${P}/plan/restore`],
    ];
    for (const [method, path] of writes) {
      const r = await k.call("owner", method, path, { rev: "x" });
      expect([method, path, r.status]).toEqual([method, path, 400]);
    }
    const raw = await k.kaneo.routes.request(`${P}/arrangement`, {
      method: "PUT",
      headers: { "x-role": "owner", "content-type": "application/json" },
      body: "{not json",
    });
    expect(raw.status).toBe(400);
  });

  it("answers 404 for a Sprint or version that is gone", async () => {
    expect(
      (
        await k.call("owner", "PUT", `${P}/sprints/gone`, {
          ...sprint,
          rev: 0,
        })
      ).status,
    ).toBe(404);
    expect(
      (await k.call("owner", "DELETE", `${P}/sprints/gone?rev=0`)).status,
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
    await k.call("owner", "POST", `${P}/sprints`, { ...sprint, rev: 0 });
    const two = await k.call("owner", "POST", `${P}/sprints`, {
      name: "S2",
      start: "2027-02-01",
      end: "2027-02-28",
      rev: 1,
    });
    const [first, second] = two.body.sprints;
    const r = await k.call("owner", "PUT", `${P}/sprints/${second.id}`, {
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
});
