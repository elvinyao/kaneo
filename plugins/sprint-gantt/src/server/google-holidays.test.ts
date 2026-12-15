import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  fetchGoogleHolidays,
  GOOGLE_JP_HOLIDAYS,
  parseGoogleHolidays,
} from "./google-holidays.js";
import { event, SAMPLE_ICS } from "./test-google-ics.js";

afterEach(() => vi.unstubAllGlobals());

describe("parseGoogleHolidays", () => {
  it("keeps national holidays only, sorted by date", () => {
    expect(parseGoogleHolidays(SAMPLE_ICS)).toEqual([
      { date: "2027-01-01", name: "元日" },
      { date: "2027-03-22", name: "春分の日 振替休日" },
    ]);
  });

  it("unfolds lines, unescapes names and skips broken events", () => {
    const ics = [
      event([
        "DTSTART;VALUE=DATE:20280101",
        "SUMMARY:元日\\, 新年\\;",
        " \\\\ 祝",
        "DESCRIPTION:祝日",
      ]),
      event(["DTSTART:20280102", "DESCRIPTION:祝日"]),
      event(["DTSTART:20280102", "SUMMARY:again", "DESCRIPTION:祝日"]),
      event(["SUMMARY:no date", "DESCRIPTION:祝日"]),
      event(["DTSTART:20280103", "SUMMARY:no description"]),
      event(["DTSTART:2028", "SUMMARY:bad date", "DESCRIPTION:祝日"]),
    ].join("\n");
    expect(parseGoogleHolidays(ics)).toEqual([
      { date: "2028-01-01", name: "元日, 新年;\\ 祝" },
      { date: "2028-01-02", name: "again" },
    ]);
    expect(
      parseGoogleHolidays(event(["DTSTART:20280102", "DESCRIPTION:祝日"])),
    ).toEqual([{ date: "2028-01-02", name: "祝日" }]);
  });
});

describe("fetchGoogleHolidays", () => {
  it("reads Google's calendar", async () => {
    const fetch = vi.fn(async () => new Response(SAMPLE_ICS));
    vi.stubGlobal("fetch", fetch);
    expect(await fetchGoogleHolidays()).toHaveLength(2);
    expect(fetch).toHaveBeenCalledWith(GOOGLE_JP_HOLIDAYS, expect.anything());
  });

  it("fails on an error answer or a calendar without holidays", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 503 }));
    await expect(fetchGoogleHolidays()).rejects.toThrow("503");
    vi.stubGlobal("fetch", async () => new Response("BEGIN:VCALENDAR"));
    await expect(fetchGoogleHolidays()).rejects.toThrow("no holidays");
  });
});
