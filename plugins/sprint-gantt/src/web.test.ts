import { describe, expect, it } from "vite-plus/test";
import plugin from "./web.js";
import { HolidaySettings } from "./web/holiday-settings.js";
import { SprintGanttView } from "./web/sprint-gantt-view.js";
import { task } from "./web/test-host.js";

describe("web plugin", () => {
  it("adds the gantt view and the holiday settings", () => {
    expect(plugin.kind).toBe("kaneo-web");
    const [view] = plugin.projectViews ?? [];
    expect(view).toMatchObject({
      id: "sprint-gantt",
      title: "view.title",
      scope: "schedule",
      component: SprintGanttView,
    });
    expect(plugin.settingsPanel).toBe(HolidaySettings);
    expect(Object.keys(plugin.translations ?? {})).toEqual([
      "en-US",
      "ja-JP",
      "zh-CN",
    ]);
  });

  it("counts tasks with either date as shown in the view", () => {
    const counts = plugin.projectViews?.[0]?.countsTask;
    expect(counts?.(task("a", "2026-12-14", null))).toBe(true);
    expect(counts?.(task("b", null, "2026-12-14"))).toBe(true);
    expect(counts?.(task("c", null, null))).toBe(false);
  });
});
