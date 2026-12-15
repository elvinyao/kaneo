// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  addSprint,
  dayX,
  dragBy,
  NOW,
  openGantt,
  select,
  shape,
  setupGanttTests,
  timeline,
} from "./test-gantt.js";
import {
  fakeHost,
  type Host,
  iso,
  PROJECT,
  subtask,
  task,
} from "./test-host.js";
import { SETTLE_MS } from "./use-timeline-edit.js";

setupGanttTests();

const P = `/projects/${PROJECT}`;
const dates = (start: string, end: string) => ({
  startDate: iso(start),
  dueDate: iso(end),
});
const handle = (mode: "start" | "end", kind = "item") => {
  const el = document.querySelector(
    `[data-hit=handle][data-kind=${kind}][data-mode=${mode}]`,
  );
  if (!el) throw new Error("no handle");
  return el;
};
const plan = async (host: Host) =>
  (await host.server.call("viewer", "GET", `${P}/plan`)).body;
const y = (el: Element) => Number(el.getAttribute("y"));
const key = (k: string, more: object = {}) =>
  fireEvent.keyDown(timeline(), { key: k, ...more });

describe("moving and stretching bars", () => {
  it("moves a bar keeping its working days, writes both dates and logs it", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    dragBy(shape("bar", "a"), 2);
    // Wednesday to the next Tuesday: still five working days.
    await waitFor(() =>
      expect(host.updateTask).toHaveBeenCalledWith(
        "a",
        dates("2026-12-16", "2026-12-22"),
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
    expect((await plan(host)).rev).toBe(0);
  });

  it("keeps a saved move drawn while Kaneo catches up, for a while at most", async () => {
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

  it("changes the start or end by the handles of the selected bar", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    select(shape("bar", "a"));
    dragBy(handle("end"), 3);
    await waitFor(() =>
      expect(host.updateTask).toHaveBeenCalledWith(
        "a",
        dates("2026-12-14", "2026-12-21"),
      ),
    );
    dragBy(handle("start"), -3);
    await waitFor(() =>
      expect(host.updateTask).toHaveBeenLastCalledWith(
        "a",
        dates("2026-12-11", "2026-12-21"),
      ),
    );
  });

  it("holds a sub-task inside its parent and highlights the parent", async () => {
    const host = fakeHost({
      tasks: [
        task("parent", "2026-12-14", "2026-12-18"),
        task("kid", "2026-12-15", "2026-12-16"),
      ],
      relations: [subtask("parent", "kid")],
    });
    await openGantt("parent");
    dragBy(shape("bar", "kid"), 7, { keep: true });
    expect(shape("box", "parent").getAttribute("class")).toContain("ksg-hit");
    fireEvent.pointerUp(timeline());
    expect(shape("box", "parent").getAttribute("class")).not.toContain(
      "ksg-hit",
    );
    expect(host.updateTask).not.toHaveBeenCalled();
  });

  it("holds a task inside its Sprint and highlights the Sprint", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await addSprint(host, "S", "2026-12-14", "2026-12-31", ["a"]);
    await openGantt("a");
    dragBy(shape("bar", "a"), 20, { keep: true });
    expect(
      document.querySelector(".ksg-frame")?.getAttribute("class"),
    ).toContain("ksg-hit");
    fireEvent.pointerUp(timeline());
    expect(host.updateTask).not.toHaveBeenCalled();
  });

  it("moves a parent with its sub-tasks by their working days", async () => {
    const host = fakeHost({
      tasks: [
        task("parent", "2026-12-14", "2026-12-18"),
        task("kid", "2026-12-17", "2026-12-18"),
      ],
      relations: [subtask("parent", "kid")],
    });
    await openGantt("parent");
    dragBy(shape("box", "parent"), 1);
    await waitFor(() => expect(host.updateTask).toHaveBeenCalledTimes(2));
    expect(host.updateTask).toHaveBeenCalledWith(
      "parent",
      dates("2026-12-15", "2026-12-21"),
    );
    // Thu–Fri one working day on is Fri–Mon.
    expect(host.updateTask).toHaveBeenCalledWith(
      "kid",
      dates("2026-12-18", "2026-12-21"),
    );
  });

  it("drops the move when the pointer is cancelled, and ignores stray input", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    const x = shape("bar", "a").getAttribute("x");
    dragBy(shape("bar", "a"), 3, { keep: true });
    expect(shape("bar", "a").getAttribute("x")).not.toBe(x);
    fireEvent.pointerCancel(timeline());
    expect(shape("bar", "a").getAttribute("x")).toBe(x);
    // A move with nothing pressed, a right click, and a tiny wobble.
    fireEvent.pointerMove(timeline(), { clientX: 400 });
    fireEvent.pointerDown(shape("bar", "a"), { button: 2 });
    fireEvent.pointerUp(timeline());
    dragBy(shape("bar", "a"), 0.1);
    expect(host.updateTask).not.toHaveBeenCalled();
    expect(host.openTask).not.toHaveBeenCalled();
  });
});

describe("rows and lanes", () => {
  it("drags a task up into a row it can share", async () => {
    const host = fakeHost({
      tasks: [
        task("a", "2026-12-14", "2026-12-15"),
        task("b", "2026-12-17", "2026-12-18"),
        task("c", "2026-12-14", "2026-12-16"),
      ],
    });
    // Saved with b on a row of its own, below c.
    await host.server.call("owner", "PUT", `${P}/arrangement`, {
      rev: 0,
      membership: {},
      rows: { a: 0, c: 1, b: 2 },
      lanes: {},
    });
    await openGantt("a");
    const [a, b] = [shape("bar", "a"), shape("bar", "b")];
    expect(y(b)).toBeGreaterThan(y(a));
    dragBy(b, 0, { dy: y(a) - y(b) });
    await waitFor(async () =>
      expect((await plan(host)).rows).toEqual({ a: 0, b: 0, c: 1 }),
    );
    expect((await plan(host)).rev).toBe(2);
    expect(host.updateTask).not.toHaveBeenCalled();
    await waitFor(() => expect(y(shape("bar", "b"))).toBe(y(a)));
  });

  it("keeps the row when the task is dragged over the header", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    dragBy(shape("bar", "a"), 1, { dy: -y(shape("bar", "a")) + 5 });
    await waitFor(() =>
      expect(host.updateTask).toHaveBeenCalledWith(
        "a",
        dates("2026-12-15", "2026-12-21"),
      ),
    );
    expect((await plan(host)).rev).toBe(0);
  });

  it("holds a task out of a row where it would overlap", async () => {
    const host = fakeHost({
      tasks: [
        task("a", "2026-12-14", "2026-12-16"),
        task("b", "2026-12-15", "2026-12-18"),
      ],
    });
    await openGantt("a");
    const [a, b] = [shape("bar", "a"), shape("bar", "b")];
    dragBy(b, 0, { dy: y(a) - y(b), keep: true });
    fireEvent.pointerUp(timeline());
    expect((await plan(host)).rev).toBe(0);
  });

  it("moves a task into a Sprint, into its empty row", async () => {
    const host = fakeHost({
      tasks: [
        task("a", "2026-12-14", "2026-12-18"),
        task("b", "2026-12-15", "2026-12-16"),
      ],
    });
    const id = await addSprint(host, "S", "2026-12-14", "2027-01-08", ["a"]);
    await openGantt("a");
    const [a, b] = [shape("bar", "a"), shape("bar", "b")];
    // The empty row under a, at the bottom of the Sprint.
    dragBy(b, 0, { dy: y(a) + 32 - y(b) });
    await waitFor(async () =>
      expect(await plan(host)).toMatchObject({
        membership: { a: id, b: id },
        rows: { a: 0, b: 1 },
      }),
    );
  });

  it("drags a sub-task into a new lane of its parent", async () => {
    const host = fakeHost({
      tasks: [
        task("parent", "2026-12-14", "2026-12-24"),
        task("k1", "2026-12-15", "2026-12-16"),
        task("k2", "2026-12-21", "2026-12-22"),
      ],
      relations: [subtask("parent", "k1"), subtask("parent", "k2")],
    });
    await openGantt("parent");
    expect(y(shape("bar", "k1"))).toBe(y(shape("bar", "k2")));
    dragBy(shape("bar", "k1"), 0, { dy: 24 });
    await waitFor(async () =>
      expect((await plan(host)).lanes).toEqual({ k1: 1, k2: 0 }),
    );
  });
});

describe("Sprint dates", () => {
  it("saves new Sprint dates and moves no task", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    const id = await addSprint(host, "S", "2026-12-14", "2027-01-08", ["a"]);
    await openGantt("a");
    dragBy(handle("end", "frame"), 7);
    await waitFor(async () =>
      expect((await plan(host)).sprints[0]).toMatchObject({
        id,
        end: "2027-01-15",
      }),
    );
    expect(host.updateTask).not.toHaveBeenCalled();
  });

  it("does not shrink a Sprint past its tasks, and a click on a handle does nothing", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    const id = await addSprint(host, "S", "2026-12-14", "2027-01-08", ["a"]);
    await openGantt("a");
    dragBy(handle("start", "frame"), 3, { keep: true });
    expect(
      document.querySelector(".ksg-frame")?.getAttribute("class"),
    ).toContain("ksg-hit");
    fireEvent.pointerUp(timeline());
    dragBy(handle("end", "frame"), 0);
    fireEvent.doubleClick(handle("end", "frame"));
    expect(host.openTask).not.toHaveBeenCalled();
    expect((await plan(host)).sprints[0]).toMatchObject({
      id,
      start: "2026-12-14",
    });
  });

  it("shows the latest plan when someone changed it first", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await addSprint(host, "S", "2026-12-14", "2027-01-08", ["a"]);
    await openGantt("a");
    await addSprint(host, "Other", "2027-02-01", "2027-02-26");
    dragBy(handle("end", "frame"), 7);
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
    dragBy(handle("end", "frame"), 7);
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Could not save the change. Try again.",
      ),
    );
  });
});

describe("selecting, opening and keys", () => {
  it("selects on press, opens on double-click and clears on an empty spot", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    const selected = () =>
      shape("bar", "a").closest("g")?.getAttribute("class") ?? "";
    select(shape("bar", "a"));
    expect(selected()).toContain("ksg-selected");
    fireEvent.doubleClick(timeline());
    expect(host.openTask).toHaveBeenCalledWith("a");
    fireEvent.pointerDown(timeline(), { button: 0 });
    expect(selected()).not.toContain("ksg-selected");
    fireEvent.doubleClick(timeline());
    expect(host.openTask).toHaveBeenCalledTimes(1);
  });

  it("moves the selected task a working day with the arrows, or its end with Shift", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    key("ArrowRight");
    expect(host.updateTask).not.toHaveBeenCalled();
    select(shape("bar", "a"));
    key("ArrowRight");
    await waitFor(() =>
      expect(host.updateTask).toHaveBeenCalledWith(
        "a",
        dates("2026-12-15", "2026-12-21"),
      ),
    );
    key("ArrowLeft", { shiftKey: true });
    await waitFor(() =>
      expect(host.updateTask).toHaveBeenLastCalledWith(
        "a",
        dates("2026-12-15", "2026-12-18"),
      ),
    );
    key("Enter");
    expect(host.openTask).toHaveBeenCalledWith("a");
    key("Escape");
    key("ArrowRight");
    expect(host.updateTask).toHaveBeenCalledTimes(2);
  });

  it("changes rows with ↑ ↓, skipping rows that change nothing", async () => {
    const host = fakeHost({
      tasks: [
        task("a", "2026-12-14", "2026-12-15"),
        task("b", "2026-12-17", "2026-12-18"),
      ],
    });
    await openGantt("a");
    select(shape("bar", "a"));
    key("ArrowDown");
    await waitFor(async () =>
      expect((await plan(host)).rows).toEqual({ a: 1, b: 0 }),
    );
    // Already alone at the bottom: the empty row below changes nothing.
    key("ArrowDown");
    key("ArrowUp");
    await waitFor(async () =>
      expect((await plan(host)).rows).toEqual({ a: 0, b: 0 }),
    );
    expect((await plan(host)).rev).toBe(2);
  });

  it("holds a key move that breaks a rule, and highlights what holds it", async () => {
    const host = fakeHost({
      tasks: [
        task("parent", "2026-12-14", "2026-12-18"),
        task("kid", "2026-12-17", "2026-12-18"),
      ],
      relations: [subtask("parent", "kid")],
    });
    await openGantt("parent");
    select(shape("bar", "kid"));
    key("ArrowRight");
    expect(shape("box", "parent").getAttribute("class")).toContain("ksg-hit");
    key("a");
    expect(host.updateTask).not.toHaveBeenCalled();
  });

  it("lets people who may not edit open the selected task, nothing more", async () => {
    const host = fakeHost({
      role: "member",
      tasks: [task("a", "2026-12-14", "2026-12-18")],
    });
    await openGantt("a");
    select(shape("bar", "a"));
    key("ArrowRight");
    key("Enter");
    expect(host.openTask).toHaveBeenCalledWith("a");
    expect(host.updateTask).not.toHaveBeenCalled();
  });
});
