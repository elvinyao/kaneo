// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  addSprint,
  dayX,
  dragBy,
  NOW,
  openGantt,
  shape,
  setupGanttTests,
  WEEK_PX,
} from "./test-gantt.js";
import { fakeHost, iso, PROJECT, subtask, task } from "./test-host.js";
import { SETTLE_MS } from "./use-timeline-drag.js";

setupGanttTests();

const P = `/projects/${PROJECT}`;
const dates = (start: string, end: string) => ({
  startDate: iso(start),
  dueDate: iso(end),
});
const handle = (mode: "start" | "end") => {
  const el = document.querySelector(`[data-hit=handle][data-mode=${mode}]`);
  if (!el) throw new Error("no handle");
  return el;
};

describe("dragging bars", () => {
  it("moves a bar, writes both dates and logs the drag", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    dragBy(shape("bar", "a"), 2);
    await waitFor(() =>
      expect(host.updateTask).toHaveBeenCalledWith(
        "a",
        dates("2026-12-16", "2026-12-20"),
      ),
    );
    await waitFor(async () => {
      const day = await host.server.call(
        "viewer",
        "GET",
        `${P}/history/2026-12-15`,
      );
      expect(day.body.map((e: { reason: string }) => e.reason)).toContain(
        "drag",
      );
    });
  });

  it("keeps a saved drag drawn while Kaneo catches up, for a while at most", async () => {
    vi.useFakeTimers({
      toFake: ["Date", "setTimeout", "clearTimeout"],
      shouldAdvanceTime: true,
    });
    vi.setSystemTime(NOW);
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    const x = () => Number(shape("bar", "a").getAttribute("x"));
    const from = x();
    // Saved, but Kaneo's data still has the old dates.
    host.updateTask.mockImplementationOnce(async () => {});
    dragBy(shape("bar", "a"), 2);
    await waitFor(() => expect(host.updateTask).toHaveBeenCalled());
    const moved = from + dayX("2026-12-16") - dayX("2026-12-14");
    await vi.advanceTimersByTimeAsync(SETTLE_MS - 500);
    expect(x()).toBeCloseTo(moved);
    await vi.advanceTimersByTimeAsync(500);
    await waitFor(() => expect(x()).toBeCloseTo(from));
  });

  it("changes only the start or the end when a bar is grabbed by its edge", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    const box = () => shape("bar", "a").getBoundingClientRect();
    dragBy(shape("bar", "a"), 3, { x: box().right - 2 });
    await waitFor(() =>
      expect(host.updateTask).toHaveBeenLastCalledWith(
        "a",
        dates("2026-12-14", "2026-12-21"),
      ),
    );
    dragBy(shape("bar", "a"), -1, { x: box().left + 2 });
    await waitFor(() =>
      expect(host.updateTask).toHaveBeenLastCalledWith(
        "a",
        dates("2026-12-13", "2026-12-21"),
      ),
    );
  });

  it("stops a sub-task at its parent's box and highlights the box", async () => {
    const host = fakeHost({
      tasks: [
        task("parent", "2026-12-14", "2026-12-31"),
        task("kid", "2026-12-28", "2026-12-30"),
      ],
      relations: [subtask("parent", "kid")],
    });
    await openGantt("parent");
    const kid = shape("bar", "kid");
    const svg = kid.closest("svg") as SVGSVGElement;
    const r = kid.getBoundingClientRect();
    const x = r.left + r.width / 2;
    fireEvent.pointerDown(kid, { clientX: x, clientY: r.top + 2, button: 0 });
    fireEvent.pointerMove(svg, { clientX: x + 5 * WEEK_PX });
    expect(shape("box", "parent").getAttribute("class")).toContain("ksg-hit");
    fireEvent.pointerUp(svg);
    expect(shape("box", "parent").getAttribute("class")).not.toContain(
      "ksg-hit",
    );
    await waitFor(() =>
      expect(host.updateTask).toHaveBeenCalledWith(
        "kid",
        dates("2026-12-29", "2026-12-31"),
      ),
    );
  });

  it("drops the drag when the pointer is cancelled", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    const bar = shape("bar", "a");
    const svg = bar.closest("svg") as SVGSVGElement;
    const before = bar.getAttribute("x");
    fireEvent.pointerDown(bar, { clientX: 150, button: 0 });
    fireEvent.pointerMove(svg, { clientX: 150 + 3 * WEEK_PX });
    expect(shape("bar", "a").getAttribute("x")).not.toBe(before);
    fireEvent.pointerCancel(svg);
    expect(shape("bar", "a").getAttribute("x")).toBe(before);
    fireEvent.pointerUp(svg);
    expect(host.updateTask).not.toHaveBeenCalled();
  });

  it("opens a card on a click, also after a tiny wobble", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    const bar = shape("bar", "a");
    const svg = bar.closest("svg") as SVGSVGElement;
    fireEvent.pointerDown(bar, { clientX: 150, button: 0 });
    fireEvent.pointerMove(svg, { clientX: 151 });
    fireEvent.pointerUp(svg);
    expect(host.openTask).toHaveBeenCalledWith("a");
    expect(host.updateTask).not.toHaveBeenCalled();
  });

  it("ignores presses off the shapes, other buttons and stray moves", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    const bar = shape("bar", "a");
    const svg = bar.closest("svg") as SVGSVGElement;
    fireEvent.pointerMove(svg, { clientX: 300 });
    fireEvent.pointerDown(svg, { clientX: 150, button: 0 });
    fireEvent.pointerUp(svg);
    fireEvent.pointerDown(bar, { clientX: 150, button: 2 });
    fireEvent.pointerUp(svg);
    expect(host.openTask).not.toHaveBeenCalled();
  });
});

describe("dragging a Sprint frame", () => {
  it("saves new Sprint dates and moves no task", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await addSprint(host, "S", "2026-12-14", "2027-01-08", ["a"]);
    await openGantt("a");
    dragBy(handle("end"), 7);
    await waitFor(async () => {
      const plan = await host.server.call("viewer", "GET", `${P}/plan`);
      expect(plan.body.sprints[0].end).toBe("2027-01-15");
    });
    expect(host.updateTask).not.toHaveBeenCalled();
  });

  it("does not shrink a Sprint past its tasks, and a click on a handle does nothing", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    const id = await addSprint(host, "S", "2026-12-14", "2027-01-08", ["a"]);
    await openGantt("a");
    const rev = (await host.server.call("viewer", "GET", `${P}/plan`)).body.rev;
    const start = handle("start");
    const svg = start.closest("svg") as SVGSVGElement;
    const x = start.getBoundingClientRect().left + 4;
    fireEvent.pointerDown(start, { clientX: x, button: 0 });
    fireEvent.pointerMove(svg, { clientX: x + 3 * WEEK_PX });
    expect(
      document.querySelector(".ksg-frame")?.getAttribute("class"),
    ).toContain("ksg-hit");
    fireEvent.pointerUp(svg);
    fireEvent.pointerDown(handle("end"), { clientX: 500, button: 0 });
    fireEvent.pointerUp(svg);
    await waitFor(() => expect(host.openTask).not.toHaveBeenCalled());
    const plan = (await host.server.call("viewer", "GET", `${P}/plan`)).body;
    expect(plan.rev).toBe(rev);
    expect(plan.sprints[0]).toMatchObject({ id, start: "2026-12-14" });
  });

  it("shows the latest plan when someone changed it first", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await addSprint(host, "S", "2026-12-14", "2027-01-08", ["a"]);
    await openGantt("a");
    await addSprint(host, "Other", "2027-02-01", "2027-02-26");
    dragBy(handle("end"), 7);
    await waitFor(() =>
      expect(host.toast.info).toHaveBeenCalledWith(
        "Someone changed the plan first. Showing the latest.",
      ),
    );
    expect(await screen.findByText("Other")).toBeTruthy();
  });

  it("says so when the Sprint could not be saved", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    const id = await addSprint(host, "S", "2026-12-14", "2027-01-08", ["a"]);
    await openGantt("a");
    host.fail(`PUT ${P}/sprints/${id}`);
    dragBy(handle("end"), 7);
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Could not save the change. Try again.",
      ),
    );
  });
});

describe("dragging a period box", () => {
  const family = () =>
    fakeHost({
      tasks: [
        task("parent", "2026-12-14", "2026-12-24"),
        task("kid", "2026-12-15", "2026-12-16"),
      ],
      relations: [subtask("parent", "kid")],
    });

  it("moves the parent with its sub-tasks by the strip at the top", async () => {
    const host = family();
    await openGantt("parent");
    const box = shape("box", "parent");
    dragBy(box, 7, { y: box.getBoundingClientRect().top + 2 });
    await waitFor(() => expect(host.updateTask).toHaveBeenCalledTimes(2));
    expect(host.updateTask).toHaveBeenCalledWith(
      "parent",
      dates("2026-12-21", "2026-12-31"),
    );
    expect(host.updateTask).toHaveBeenCalledWith(
      "kid",
      dates("2026-12-22", "2026-12-23"),
    );
  });

  it("resizes the box by its edge but not past a sub-task", async () => {
    const host = family();
    await openGantt("parent");
    const box = shape("box", "parent");
    const r = box.getBoundingClientRect();
    dragBy(box, 5, { x: r.left + 2, y: r.top + 20 });
    await waitFor(() =>
      expect(host.updateTask).toHaveBeenCalledWith(
        "parent",
        dates("2026-12-15", "2026-12-24"),
      ),
    );
  });
});
