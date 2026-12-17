import { describe, expect, it } from "vite-plus/test";
import {
  hourPrefixes,
  logPrefix,
  minutePrefixes,
  sixtyPrefixes,
  tokyoDay,
} from "./log-keys.js";

describe("log keys", () => {
  it("names the Tokyo day a moment falls on", () => {
    expect(tokyoDay(Date.parse("2026-12-15T14:59:59Z"))).toBe("2026-12-15");
    expect(tokyoDay(Date.parse("2026-12-15T15:00:00Z"))).toBe("2026-12-16");
  });

  it("splits a Tokyo day into its 24 UTC hours", () => {
    const day = logPrefix("p1", "2026-12-15");
    const hours = hourPrefixes(day, "2026-12-15");
    expect(hours).toHaveLength(24);
    expect(hours[0]).toBe("log:p1:2026-12-15:2026-12-14T15");
    expect(hours[8]).toBe("log:p1:2026-12-15:2026-12-14T23");
    expect(hours[9]).toBe("log:p1:2026-12-15:2026-12-15T00");
    expect(hours[23]).toBe("log:p1:2026-12-15:2026-12-15T14");
  });

  it("splits an hour into minutes and a minute into seconds", () => {
    const minutes = sixtyPrefixes("x:2026-12-15T03");
    expect([minutes[0], minutes[59]]).toEqual([
      "x:2026-12-15T03:00",
      "x:2026-12-15T03:59",
    ]);
    expect(sixtyPrefixes("x:2026-12-15T03:07")[9]).toBe(
      "x:2026-12-15T03:07:09",
    );
  });

  it("lists the minutes of a window under each minute's own Tokyo day", () => {
    expect(
      minutePrefixes(
        "p1",
        Date.parse("2026-12-15T14:58:10Z"),
        Date.parse("2026-12-15T15:00:10Z"),
      ),
    ).toEqual([
      "log:p1:2026-12-15:2026-12-15T14:58",
      "log:p1:2026-12-15:2026-12-15T14:59",
      "log:p1:2026-12-16:2026-12-15T15:00",
    ]);
    const now = Date.parse("2026-12-15T03:00:30Z");
    expect(minutePrefixes("p1", now, now)).toEqual([
      "log:p1:2026-12-15:2026-12-15T03:00",
    ]);
  });
});
