import { describe, expect, it } from "vite-plus/test";
import { withLock } from "./lock.js";

describe("withLock", () => {
  it("runs one call per key at a time, in order", async () => {
    const seen: string[] = [];
    let release = () => {};
    const first = withLock("k", async () => {
      await new Promise<void>((r) => (release = r));
      seen.push("first");
    });
    const second = withLock("k", async () => {
      seen.push("second");
    });
    await Promise.resolve();
    expect(seen).toEqual([]);
    release();
    await Promise.all([first, second]);
    expect(seen).toEqual(["first", "second"]);
  });

  it("keeps going after a call fails", async () => {
    const failed = withLock("k", async () => {
      throw new Error("boom");
    });
    await expect(failed).rejects.toThrow("boom");
    await expect(withLock("k", async () => "next")).resolves.toBe("next");
  });
});
