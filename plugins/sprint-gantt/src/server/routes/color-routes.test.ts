import { beforeEach, describe, expect, it } from "vite-plus/test";
import { fakeKaneo } from "../fake-kaneo.js";
import { registerRoutes } from "./index.js";

const W = "/workspaces/w1/colors";

let k: ReturnType<typeof fakeKaneo>;
beforeEach(() => {
  k = fakeKaneo();
  registerRoutes(k.kaneo);
});

describe("personal colours", () => {
  it("lets everyone set their own colour and read everyone's", async () => {
    expect((await k.call(null, "GET", W)).status).toBe(401);
    expect((await k.call("viewer", "GET", W)).body).toEqual({});
    const mine = await k.call("viewer", "PUT", `${W}/me`, { color: "#E5484D" });
    expect(mine.body).toEqual({ userId: "user-viewer", color: "#e5484d" });
    await k.call("member", "PUT", `${W}/me`, { color: "#0e9bd8" });
    expect((await k.call("viewer", "GET", W)).body).toEqual({
      "user-viewer": "#e5484d",
      "user-member": "#0e9bd8",
    });
  });

  it("lets only admins set someone else's colour", async () => {
    const body = { color: "#2f9e6b" };
    expect((await k.call("member", "PUT", `${W}/user-x`, body)).status).toBe(
      403,
    );
    const r = await k.call("owner", "PUT", `${W}/user-x`, body);
    expect(r.body).toEqual({ userId: "user-x", color: "#2f9e6b" });
    expect((await k.call("viewer", "GET", W)).body).toEqual({
      "user-x": "#2f9e6b",
    });
  });

  it("refuses something that is not a colour", async () => {
    expect(
      (await k.call("member", "PUT", `${W}/me`, { color: "red" })).status,
    ).toBe(400);
    expect(
      (await k.call("owner", "PUT", `${W}/user-x`, { color: "#12345" })).status,
    ).toBe(400);
  });
});
