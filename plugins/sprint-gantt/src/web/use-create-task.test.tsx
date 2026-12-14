// @vitest-environment jsdom
import { fireEvent, renderHook, waitFor } from "@testing-library/react";
import { dayFromYmd } from "../shared/day.js";
import { describe, expect, it } from "vite-plus/test";
import {
  addSprint,
  dayX,
  dragBy,
  openGantt,
  shape,
  setupGanttTests,
  WEEK_PX,
} from "./test-gantt.js";
import {
  COLUMNS,
  fakeHost,
  iso,
  PROJECT,
  queryWrapper,
  subtask,
  task,
} from "./test-host.js";
import { useCreateTask } from "./use-create-task.js";

setupGanttTests();

const P = `/projects/${PROJECT}`;
const blank = (frame: string) => {
  const el = document.querySelector(`[data-hit=blank][data-frame="${frame}"]`);
  if (!el) throw new Error("no empty row");
  return el;
};
const created = (host: ReturnType<typeof fakeHost>) =>
  host.tasks().find((t) => t.id === "new-1");

describe("creating a task by dragging over an empty row", () => {
  it("puts it last in the Sprint, within the Sprint's days, and opens it", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    const id = await addSprint(host, "S", "2026-12-14", "2027-01-08", ["a"]);
    await openGantt("a");
    const row = blank(id);
    const svg = row.closest("svg") as SVGSVGElement;
    const x = dayX("2027-01-05") + 2;
    fireEvent.pointerDown(row, { clientX: x, clientY: 0, button: 0 });
    fireEvent.pointerMove(svg, { clientX: x + 10 * WEEK_PX });
    expect(document.querySelector(".ksg-ghost")).not.toBeNull();
    fireEvent.pointerUp(svg);
    expect(document.querySelector(".ksg-ghost")).toBeNull();

    await waitFor(() => expect(host.openTask).toHaveBeenCalledWith("new-1"));
    expect(created(host)).toMatchObject({
      title: "New task",
      status: "to-do",
      startDate: iso("2027-01-05"),
      dueDate: iso("2027-01-08"),
    });
    const plan = (await host.server.call("viewer", "GET", `${P}/plan`)).body;
    expect(plan.membership["new-1"]).toBe(id);
    expect(plan.order.at(-1)).toBe("new-1");
    const day = await host.server.call(
      "viewer",
      "GET",
      `${P}/history/2026-12-15`,
    );
    expect(day.body.map((e: { reason: string }) => e.reason)).toContain(
      "create",
    );
  });

  it("puts it outside the Sprints from the bottom row, in the first open column", async () => {
    const host = fakeHost({
      tasks: [task("a", "2026-12-14", "2026-12-18")],
      columns: [
        { id: "c1", name: "Done", slug: "done", isFinal: true },
        { id: "c2", name: "Doing", slug: "doing", isFinal: false },
      ],
    });
    await openGantt("a");
    dragBy(blank(""), -2, { x: dayX("2026-12-20") + 2 });
    await waitFor(() => expect(host.openTask).toHaveBeenCalledWith("new-1"));
    expect(created(host)).toMatchObject({
      status: "doing",
      startDate: iso("2026-12-18"),
      dueDate: iso("2026-12-20"),
    });
    const plan = (await host.server.call("viewer", "GET", `${P}/plan`)).body;
    expect(plan.membership).toEqual({});
  });

  it("falls back to the first column, or to-do when the board has none", async () => {
    const finals = COLUMNS.map((c) => ({ ...c, isFinal: true }));
    const host = fakeHost({
      tasks: [task("a", "2026-12-14", "2026-12-18")],
      columns: finals,
    });
    const view = await openGantt("a");
    dragBy(blank(""), 1, { x: dayX("2026-12-20") + 2 });
    await waitFor(() => expect(created(host)?.status).toBe("to-do"));
    view.unmount();

    const bare = fakeHost({
      tasks: [task("a", "2026-12-14", "2026-12-18")],
      columns: [],
    });
    await openGantt("a");
    dragBy(blank(""), 1, { x: dayX("2026-12-20") + 2 });
    await waitFor(() => expect(created(bare)?.status).toBe("to-do"));
  });

  it("creates nothing on a plain click", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    dragBy(blank(""), 0);
    expect(host.tasks()).toHaveLength(1);
    expect(host.openTask).not.toHaveBeenCalled();
  });

  it("says so when the task could not be created", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    host.fail(`POST /task/${PROJECT}`);
    await openGantt("a");
    dragBy(blank(""), 2, { x: dayX("2026-12-20") + 2 });
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Could not save the change. Try again.",
      ),
    );
    expect(host.openTask).not.toHaveBeenCalled();
  });

  it("still opens the task when the history entry fails", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    host.fail(`POST ${P}/history`);
    await openGantt("a");
    dragBy(blank(""), 2, { x: dayX("2026-12-20") + 2 });
    await waitFor(() => expect(host.openTask).toHaveBeenCalledWith("new-1"));
    expect(host.toast.error).not.toHaveBeenCalled();
  });
});

describe("creating a sub-task inside a period box", () => {
  const press = (id: string, from: string, days: number) => {
    const box = shape("box", id);
    // Below the strip that moves the box.
    dragBy(box, days, {
      x: dayX(from) + 2,
      y: box.getBoundingClientRect().top + 20,
    });
  };

  it("links it to the parent and gives it the parent's 種別", async () => {
    const host = fakeHost({
      tasks: [task("parent", "2026-12-14", "2026-12-31")],
      kinds: { parent: "テーマ" },
    });
    await addSprint(host, "S", "2026-12-14", "2027-01-08", ["parent"]);
    await openGantt("parent");
    press("parent", "2026-12-28", 10);
    await waitFor(() => expect(host.openTask).toHaveBeenCalledWith("new-1"));
    expect(host.relations).toContainEqual(subtask("parent", "new-1"));
    expect(host.kinds.get("new-1")).toBe("テーマ");
    // Kept inside the parent's box.
    expect(created(host)?.dueDate).toBe(iso("2026-12-31"));
  });

  it("leaves 種別 empty when the parent has none or the field is missing", async () => {
    const host = fakeHost({
      tasks: [task("parent", "2026-12-14", "2026-12-31")],
      kinds: {},
    });
    const view = await openGantt("parent");
    press("parent", "2026-12-20", 1);
    await waitFor(() => expect(host.openTask).toHaveBeenCalledWith("new-1"));
    expect(host.kinds.has("new-1")).toBe(false);
    view.unmount();

    const plain = fakeHost({
      tasks: [task("parent", "2026-12-14", "2026-12-31")],
    });
    await openGantt("parent");
    press("parent", "2026-12-20", 1);
    await waitFor(() => expect(plain.openTask).toHaveBeenCalledWith("new-1"));
    expect(plain.relations).toContainEqual(subtask("parent", "new-1"));
  });
});

describe("useCreateTask before the plan is loaded", () => {
  it("creates the task, then reports that the plan has moved on", async () => {
    const host = fakeHost();
    const id = await addSprint(host, "S", "2026-12-14", "2027-01-08");
    const { result } = renderHook(() => useCreateTask(PROJECT), {
      wrapper: queryWrapper().wrapper,
    });
    await result.current({
      start: dayFromYmd("2026-12-15"),
      end: dayFromYmd("2026-12-16"),
      where: { kind: "item", sprintId: id },
      status: "to-do",
      kindFieldId: null,
    });
    // Revision 0 is behind the server's, so the Sprint is not changed.
    expect(host.toast.info).toHaveBeenCalledWith(
      "Someone changed the plan first. Showing the latest.",
    );
    expect(host.openTask).toHaveBeenCalledWith("new-1");
    const plan = (await host.server.call("viewer", "GET", `${P}/plan`)).body;
    expect(plan.membership).toEqual({});
  });
});
