import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { fakeKaneo, WORKSPACE } from "../fake-kaneo.js";
import { SAMPLE_ICS } from "../test-google-ics.js";
import { registerRoutes } from "./index.js";

const H = `/workspaces/${WORKSPACE}/holidays`;

let k: ReturnType<typeof fakeKaneo>;
beforeEach(() => {
  k = fakeKaneo();
  registerRoutes(k.kaneo);
});
afterEach(() => vi.unstubAllGlobals());

describe("holidays", () => {
  it("reads the prototype's single list as company holidays", async () => {
    await k.storage.set("holidays", [{ date: "2026-12-29", name: "年末休暇" }]);
    const r = await k.call("viewer", "GET", H);
    expect(r.body).toEqual({
      statutory: [],
      company: [{ date: "2026-12-29", name: "年末休暇" }],
    });
  });

  it("saves the two sets apart, sorted, for admins only", async () => {
    const statutory = {
      holidays: [
        { date: "2027-01-11", name: "成人の日" },
        { date: "2027-01-01", name: "元日" },
      ],
    };
    expect(
      (await k.call("member", "PUT", `${H}/statutory`, statutory)).status,
    ).toBe(403);
    await k.call("owner", "PUT", `${H}/statutory`, statutory);
    const r = await k.call("owner", "PUT", `${H}/company`, {
      holidays: [{ date: "2026-12-30", name: "年末休暇" }],
    });
    expect(r.body.statutory.map((h: { date: string }) => h.date)).toEqual([
      "2027-01-01",
      "2027-01-11",
    ]);
    expect(r.body.company).toHaveLength(1);
    expect((await k.call("owner", "PUT", `${H}/other`, statutory)).status).toBe(
      404,
    );
    expect(
      (
        await k.call("owner", "PUT", `${H}/company`, {
          holidays: [{ date: "x" }],
        })
      ).status,
    ).toBe(400);
  });

  it("replaces the public holidays from Google Calendar, for admins only", async () => {
    vi.stubGlobal("fetch", async () => new Response(SAMPLE_ICS));
    const google = { source: "google" };
    await k.call("owner", "PUT", `${H}/statutory`, {
      holidays: [{ date: "2026-01-01", name: "元日" }],
    });
    expect(
      (await k.call("member", "POST", `${H}/statutory/sync`, google)).status,
    ).toBe(403);
    expect(
      (await k.call("owner", "POST", `${H}/statutory/sync`, {})).status,
    ).toBe(400);
    const r = await k.call("owner", "POST", `${H}/statutory/sync`, google);
    expect(r.status).toBe(200);
    expect(r.body.statutory.map((h: { date: string }) => h.date)).toEqual([
      "2027-01-01",
      "2027-03-22",
    ]);
  });

  it("keeps the public holidays when Google Calendar cannot be read", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("offline");
    });
    await k.call("owner", "PUT", `${H}/statutory`, {
      holidays: [{ date: "2026-01-01", name: "元日" }],
    });
    const r = await k.call("owner", "POST", `${H}/statutory/sync`, {
      source: "google",
    });
    expect(r.status).toBe(502);
    expect((await k.call("viewer", "GET", H)).body.statutory).toHaveLength(1);
  });
});
