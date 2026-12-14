import { describe, expect, it } from "vite-plus/test";
import { initials } from "./initials.js";

describe("initials", () => {
  it("uses the family name's first character for Japanese names", () => {
    expect(initials("佐藤 花子")).toBe("佐");
  });
  it("uses up to two initials otherwise", () => {
    expect(initials("ada lovelace byron")).toBe("AL");
    expect(initials(null)).toBe("");
  });
});
