// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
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

  it("moves one working day when dragged one column across a hidden weekend in day view", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-17", "2026-12-24")] });
    await openGantt("a");
    fireEvent.click(screen.getByRole("button", { name: "Day" }));
    const bar = shape("bar", "a");
    const left = Number(bar.getAttribute("x"));
    // Grab Fri 12/18 (second column of 12/17–12/24, 28px/day) and move 28px right to Mon 12/21.
    dragBy(bar, 2.8, { x: left + 42 });
    await waitFor(() =>
      expect(host.updateTask).toHaveBeenCalledWith(
        "a",
        dates("2026-12-18", "2026-12-25"),
      ),
    );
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

  it("stops a sub-task at its parent's end and highlights the parent", async () => {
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
    // Pushed past Friday, it stops against the parent's end, not short of it.
    await waitFor(() =>
      expect(host.updateTask).toHaveBeenCalledWith(
        "kid",
        dates("2026-12-17", "2026-12-18"),
      ),
    );
  });

  it("stops a task at its Sprint's end and highlights the Sprint", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await addSprint(host, "S", "2026-12-14", "2026-12-31", ["a"]);
    await openGantt("a");
    dragBy(shape("bar", "a"), 20, { keep: true });
    expect(
      document.querySelector(".ksg-frame")?.getAttribute("class"),
    ).toContain("ksg-hit");
    fireEvent.pointerUp(timeline());
    await waitFor(() =>
      expect(host.updateTask).toHaveBeenCalledWith(
        "a",
        dates("2026-12-25", "2026-12-31"),
      ),
    );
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
  it("drags a task up above another row, renumbering the rest", async () => {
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
    const topA = y(a);
    expect(y(b)).toBeGreaterThan(topA);
    dragBy(b, 0, { dy: topA - y(b) });
    await waitFor(async () =>
      expect((await plan(host)).rows).toEqual({ b: 0, a: 1, c: 2 }),
    );
    expect((await plan(host)).rev).toBe(2);
    expect(host.updateTask).not.toHaveBeenCalled();
    await waitFor(() => expect(y(shape("bar", "b"))).toBe(topA));
  });

  it("keeps the Sprint and row of a task the filters hide when another is dragged", async () => {
    const host = fakeHost({
      tasks: [
        task("a", "2026-12-14", "2026-12-15"),
        task("h", "2026-12-16", "2026-12-17"),
        task("b", "2026-12-17", "2026-12-18"),
      ],
      hidden: ["h"],
    });
    const id = await addSprint(host, "S", "2026-12-14", "2027-01-08", [
      "a",
      "h",
      "b",
    ]);
    await host.server.call("owner", "PUT", `${P}/arrangement`, {
      rev: (await plan(host)).rev,
      membership: { a: id, h: id, b: id },
      rows: { a: 0, h: 1, b: 2 },
      lanes: {},
    });
    await openGantt("a");
    expect(document.querySelector('[data-hit=bar][data-id="h"]')).toBeNull();
    const [a, b] = [shape("bar", "a"), shape("bar", "b")];
    dragBy(b, 0, { dy: y(a) - y(b) });
    await waitFor(async () =>
      expect((await plan(host)).rows).toMatchObject({ b: 0, a: 1 }),
    );
    const saved = await plan(host);
    expect(saved.rows).toEqual({ b: 0, a: 1, h: 2 });
    expect(saved.membership).toEqual({ a: id, h: id, b: id });
    // With the filters cleared, h is back in S, under a.
    act(() => host.hide([]));
    await waitFor(() =>
      expect(
        [...document.querySelectorAll(".ksg-left-head .ksg-link")].map(
          (link) => link.textContent,
        ),
      ).toEqual(["b", "a", "h"]),
    );
  });

  it("lights the row the task will land in, and logs the move by name", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [
        task("a", "2026-12-14", "2026-12-15"),
        task("b", "2026-12-17", "2026-12-18"),
      ],
    });
    await host.server.call("owner", "PUT", `${P}/arrangement`, {
      rev: 0,
      membership: {},
      rows: { a: 0, b: 1 },
      lanes: {},
    });
    await openGantt("a");
    const [a, b] = [shape("bar", "a"), shape("bar", "b")];
    dragBy(b, 0, { dy: y(a) - y(b), keep: true });
    // Lit in the timeline and in the name column.
    expect(document.querySelectorAll(".ksg-drop-target")).toHaveLength(2);
    fireEvent.pointerUp(timeline());
    expect(document.querySelector(".ksg-drop-target")).toBeNull();
    await waitFor(async () => {
      const day = await host.server.call(
        "owner",
        "GET",
        `${P}/history/2026-12-15`,
      );
      expect(day.body).toContainEqual(
        expect.objectContaining({
          reason: "move",
          moved: [
            {
              id: "b",
              title: "b",
              from: { frameId: null, row: 1 },
              to: { frameId: null, row: 0 },
            },
          ],
        }),
      );
    });
  });

  it("warns when a move is not written to history", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [
        task("a", "2026-12-14", "2026-12-15"),
        task("b", "2026-12-17", "2026-12-18"),
      ],
    });
    host.fail(`POST ${P}/history`);
    await openGantt("a");
    const [a, b] = [shape("bar", "a"), shape("bar", "b")];
    dragBy(b, 0, { dy: y(a) - y(b) });
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Saved, but the change was not added to history.",
      ),
    );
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

  it("reorders overlapping top-level tasks without sharing a row", async () => {
    const host = fakeHost({
      tasks: [
        task("a", "2026-12-14", "2026-12-16"),
        task("b", "2026-12-15", "2026-12-18"),
      ],
    });
    await openGantt("a");
    const [a, b] = [shape("bar", "a"), shape("bar", "b")];
    dragBy(b, 0, { dy: y(a) - y(b) });
    await waitFor(async () =>
      expect((await plan(host)).rows).toEqual({ b: 0, a: 1 }),
    );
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

  it("adds the spare lane to the box only once a sub-task is dragged", async () => {
    fakeHost({
      tasks: [
        task("parent", "2026-12-14", "2026-12-24"),
        task("k1", "2026-12-15", "2026-12-16"),
      ],
      relations: [subtask("parent", "k1")],
    });
    await openGantt("parent");
    const height = () => Number(shape("box", "parent").getAttribute("height"));
    const before = height();
    // A press that does not move, like the clicks of a double-click.
    fireEvent.pointerDown(shape("bar", "k1"), { button: 0, pointerId: 1 });
    expect(height()).toBe(before);
    fireEvent.pointerUp(timeline(), { pointerId: 1 });
    select(shape("bar", "k1"));
    expect(height()).toBe(before);
    dragBy(shape("bar", "k1"), 0, { dy: 24, keep: true });
    expect(height()).toBe(before + 24);
    fireEvent.pointerCancel(timeline(), { pointerId: 1 });
    expect(height()).toBe(before);
  });

  it("shows the spare lane only while the pointer is in the box", async () => {
    fakeHost({
      tasks: [
        task("parent", "2026-12-14", "2026-12-24"),
        task("k1", "2026-12-15", "2026-12-16"),
        task("k2", "2026-12-15", "2026-12-16"),
      ],
      relations: [subtask("parent", "k1"), subtask("parent", "k2")],
    });
    await openGantt("parent");
    const height = () => Number(shape("box", "parent").getAttribute("height"));
    const before = height();
    const r = shape("bar", "k1").getBoundingClientRect();
    const to = (dy: number) =>
      fireEvent.pointerMove(timeline(), {
        clientX: r.left + r.width / 2,
        clientY: r.top + r.height / 2 + dy,
        pointerId: 1,
      });
    dragBy(shape("bar", "k1"), 0, { dy: 4, keep: true });
    expect(height()).toBe(before + 24);
    // Out of the box, k1 leaves it and no lane is kept free for it, so the
    // rows below stay where they were.
    to(400);
    expect(height()).toBe(before - 24);
    to(4);
    expect(height()).toBe(before + 24);
    fireEvent.pointerCancel(timeline(), { pointerId: 1 });
  });

  it("drags a task into a box on the timeline and pulls it back out, highlighting when blocked", async () => {
    const host = fakeHost({
      tasks: [
        task("parent", "2026-12-14", "2026-12-25"),
        task("k1", "2026-12-15", "2026-12-16"),
        task("q", "2026-12-18", "2026-12-18"),
        task("late", "2026-12-29", "2026-12-30"),
      ],
      relations: [subtask("parent", "k1")],
      kinds: { parent: "テーマ", q: "一時タスク" },
    });
    await openGantt("parent");
    // late does not fit inside parent: held back and parent highlights.
    const k1Y = y(shape("bar", "k1"));
    dragBy(shape("bar", "late"), 0, {
      dy: k1Y - y(shape("bar", "late")),
      keep: true,
    });
    expect(shape("box", "parent").getAttribute("class")).toContain("ksg-hit");
    fireEvent.pointerUp(timeline());
    // q fits beside k1 in lane 0 of parent.
    dragBy(shape("bar", "q"), 0, { dy: k1Y - y(shape("bar", "q")) });
    await waitFor(() =>
      expect(host.relations).toContainEqual(subtask("parent", "q")),
    );
    expect(host.kinds.get("q")).toBe("テーマ");
    // Drag k1 out below parent's box onto a row of its own.
    const outY =
      y(shape("box", "parent")) +
      Number(shape("box", "parent").getAttribute("height")) +
      36;
    dragBy(shape("bar", "k1"), 0, { dy: outY - y(shape("bar", "k1")) });
    await waitFor(() =>
      expect(host.relations).not.toContainEqual(subtask("parent", "k1")),
    );
  });

  it("leaves one parent when a sub-task drawn on its own, its parent filtered out, is dragged into a box", async () => {
    const host = fakeHost({
      tasks: [
        task("p", "2026-12-14", "2026-12-25"),
        task("k", "2026-12-18", "2026-12-18"),
        task("p2", "2026-12-14", "2026-12-25"),
        task("k2", "2026-12-15", "2026-12-16"),
      ],
      relations: [subtask("p", "k"), subtask("p2", "k2")],
      hidden: ["p"],
    });
    await openGantt("p2");
    // Its parent is not drawn, so k sits on a row of its own.
    expect(shape("bar", "k").dataset.container).toBe("");
    // k fits beside k2 in lane 0 of p2.
    dragBy(shape("bar", "k"), 0, {
      dy: y(shape("bar", "k2")) - y(shape("bar", "k")),
    });
    await waitFor(() =>
      expect(host.relations).toContainEqual(subtask("p2", "k")),
    );
    expect(host.relations.filter((r) => r.targetTaskId === "k")).toEqual([
      subtask("p2", "k"),
    ]);
  });

  it("drags grips in the left column to reorder, reparent, unparent and cancel", async () => {
    const host = fakeHost({
      tasks: [
        task("parent", "2026-12-14", "2026-12-25"),
        task("k1", "2026-12-15", "2026-12-16"),
        task("q", "2026-12-18", "2026-12-18"),
        task("late", "2026-12-29", "2026-12-30"),
      ],
      relations: [subtask("parent", "k1")],
    });
    await openGantt("parent");
    const left = document.querySelector(".ksg-left") as HTMLElement;
    const dragGrip = (
      name: string,
      toY: number,
      opts?: { cancel?: boolean; button?: number },
    ) => {
      const grip = screen.getByRole("button", { name: `Move ${name}` });
      fireEvent.pointerDown(grip, { button: opts?.button ?? 0, pointerId: 1 });
      fireEvent.pointerMove(left, { clientY: toY, pointerId: 1 });
      if (opts?.cancel) fireEvent.pointerCancel(left, { pointerId: 1 });
      else fireEvent.pointerUp(left, { pointerId: 1 });
    };
    // Stray move with nothing dragged, right-click, cancel, and no-op drop are ignored.
    fireEvent.pointerMove(left, { clientY: 60 });
    dragGrip("q", 55, { button: 2 });
    dragGrip("q", 46, { cancel: true });
    dragGrip("parent", 46);
    expect(host.relations).toEqual([subtask("parent", "k1")]);
    expect(document.querySelector(".ksg-drop-line")).toBeNull();

    // Drag late onto parent's middle: blocked by dates, highlights parent.
    dragGrip("late", 55);
    expect(shape("box", "parent").getAttribute("class")).toContain("ksg-hit");
    expect(host.relations).toEqual([subtask("parent", "k1")]);

    // Drag q onto parent's middle (y=55): shows drop-into and nests q under parent.
    const qGrip = screen.getByRole("button", { name: "Move q" });
    fireEvent.pointerDown(qGrip, { button: 0, pointerId: 1 });
    fireEvent.pointerMove(left, { clientY: 55, pointerId: 1 });
    expect(document.querySelector(".ksg-drop-into")).not.toBeNull();
    fireEvent.pointerMove(left, { clientY: 46, pointerId: 1 });
    expect(document.querySelector(".ksg-drop-line")).not.toBeNull();
    fireEvent.pointerMove(left, { clientY: 55, pointerId: 1 });
    fireEvent.pointerUp(left, { pointerId: 1 });
    await waitFor(() =>
      expect(host.relations).toContainEqual(subtask("parent", "q")),
    );
    // parent is already expanded by default: drag k1 out above parent (y=46).
    dragGrip("k1", 46);
    await waitFor(() =>
      expect(host.relations).toEqual([subtask("parent", "q")]),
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
    expect(
      (await screen.findAllByRole("button", { name: "Other" })).length,
    ).toBeGreaterThan(0);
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
      expect((await plan(host)).rows).toEqual({ a: 0, b: 1 }),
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
