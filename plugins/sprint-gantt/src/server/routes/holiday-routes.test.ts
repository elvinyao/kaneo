import { beforeEach, describe, expect, it } from "vite-plus/test";
import { fakeKaneo, WORKSPACE } from "../fake-kaneo.js";
import { registerRoutes } from "./index.js";

const H = `/workspaces/${WORKSPACE}/holidays`;

let k: ReturnType<typeof fakeKaneo>;
beforeEach(() => {
  k = fakeKaneo();
  registerRoutes(k.kaneo);
});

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
});
