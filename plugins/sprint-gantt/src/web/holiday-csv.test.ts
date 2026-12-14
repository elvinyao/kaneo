import { describe, expect, it } from "vite-plus/test";
import { decodeCsv, parseHolidayCsv } from "./holiday-csv.js";

describe("parseHolidayCsv", () => {
  it("reads the Cabinet Office file as statutory holidays", () => {
    const text =
      "国民の祝日・休日月日,国民の祝日・休日名称\r\n2027/1/1,元日\r\n2027/1/11,成人の日\r\n";
    expect(parseHolidayCsv(text)).toEqual({
      set: "statutory",
      holidays: [
        { date: "2027-01-01", name: "元日" },
        { date: "2027-01-11", name: "成人の日" },
      ],
    });
  });

  it("reads a company file and refuses mixed or empty files", () => {
    expect(parseHolidayCsv("﻿2026-12-29,年末休暇\n")?.set).toBe("company");
    expect(parseHolidayCsv("2026-12-29,a\n2027/1/1,b")).toBeNull();
    expect(parseHolidayCsv("date,name\n")).toBeNull();
  });

  it("decodes Shift_JIS when the bytes are not UTF-8", () => {
    // "元日" in Shift_JIS
    const sjis = new Uint8Array([0x8c, 0xb3, 0x93, 0xfa]).buffer;
    expect(decodeCsv(sjis)).toBe("元日");
    expect(decodeCsv(new TextEncoder().encode("元日").buffer)).toBe("元日");
  });
});
