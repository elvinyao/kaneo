import { describe, expect, it } from "vite-plus/test";
import { putLast } from "./put-last.js";

describe("putLast", () => {
  const a = {
    membership: { A: "S", H: "S", N: "S", X: "T" },
    rows: { A: 0, N: 1, H: 2, X: 5, L: 3 },
    lanes: { K: 0 },
  };

  it("puts the task under every other row of its Sprint", () => {
    expect(putLast(a, "N", "S")).toEqual({
      ...a,
      rows: { A: 0, N: 3, H: 2, X: 5, L: 3 },
    });
  });

  it("counts only the rows below every Sprint for a task in none", () => {
    expect(putLast(a, "M", null).rows).toMatchObject({ M: 4 });
  });

  it("starts an empty group at row 0", () => {
    expect(putLast(a, "M", "U").rows).toMatchObject({ M: 0 });
  });
});
