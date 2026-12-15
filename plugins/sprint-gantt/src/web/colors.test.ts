import { describe, expect, it } from "vite-plus/test";
import { NO_WORK, personColor, WORK_PALETTE, workColor } from "./colors.js";

describe("workColor", () => {
  const options = ["調査", "準備"];

  it("uses the saved colour, else the palette by option order", () => {
    expect(workColor("準備", options, { 準備: "#123456" })).toBe("#123456");
    expect(workColor("準備", options, {})).toBe(WORK_PALETTE[1]);
    // A value no longer among the options takes the first colour.
    expect(workColor("old", options, {})).toBe(WORK_PALETTE[0]);
  });

  it("is gray when 作業 is not set", () => {
    expect(workColor(null, options, {})).toBe(NO_WORK);
  });
});

describe("personColor", () => {
  it("uses the saved colour, else the same default for the same person", () => {
    expect(personColor("u1", { u1: "#abcdef" })).toBe("#abcdef");
    const first = personColor("u2", {});
    expect(first).toMatch(/^#[0-9a-f]{6}$/);
    expect(personColor("u2", {})).toBe(first);
  });
});
