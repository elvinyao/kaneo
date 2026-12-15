// @vitest-environment jsdom
import {
  fireEvent,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { dayFromYmd } from "../shared/day.js";
import { addSprint, openGantt, setupGanttTests } from "./test-gantt.js";
import {
  COLUMNS,
  fakeHost,
  type Host,
  iso,
  PROJECT,
  queryWrapper,
  subtask,
  task,
} from "./test-host.js";
import { useCreateTask } from "./use-create-task.js";

setupGanttTests();

const P = `/projects/${PROJECT}`;
const created = (host: Host) => host.tasks().find((t) => t.id === "new-1");
const plan = async (host: Host) =>
  (await host.server.call("viewer", "GET", `${P}/plan`)).body;

type Fill = {
  name?: string;
  where?: string;
  work?: string;
  days?: number;
  assignee?: string;
};
// Opens the form from the toolbar, fills it in and sends it.
function createTask(fill: Fill = {}) {
  fireEvent.click(screen.getByRole("button", { name: "Task" }));
  const dialog = screen.getByRole("dialog", { name: "New task" });
  const field = (name: string) => within(dialog).getByLabelText(name);
  fireEvent.change(field("Task name"), {
    target: { value: fill.name ?? "Write it" },
  });
  const choose = (name: string, text?: string) => {
    if (text === undefined) return;
    const select = field(name) as HTMLSelectElement;
    const option = [...select.options].find((o) => o.text === text);
    if (!option) throw new Error(`no ${text} in ${name}`);
    fireEvent.change(select, { target: { value: option.value } });
  };
  choose("Put in", fill.where);
  choose("作業", fill.work);
  choose("Assignee", fill.assignee);
  if (fill.days !== undefined)
    fireEvent.change(field("Working days"), { target: { value: fill.days } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Create" }));
  return dialog;
}

describe("creating a task from the toolbar", () => {
  it("puts it in today's Sprint, in the first row with room, from today", async () => {
    const host = fakeHost({
      tasks: [task("a", "2026-12-14", "2026-12-15")],
      members: [{ id: "u1", name: "Tanaka" }],
      works: {},
      workOptions: ["調査", "コード"],
    });
    const id = await addSprint(host, "S", "2026-12-14", "2027-01-08", ["a"]);
    await openGantt("a");
    createTask({ days: 3, work: "コード", assignee: "Tanaka" });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Tuesday to Thursday: three working days, in the row below "a".
    expect(created(host)).toMatchObject({
      title: "Write it",
      status: "to-do",
      startDate: iso("2026-12-15"),
      dueDate: iso("2026-12-17"),
      assigneeId: "u1",
    });
    expect(host.works.get("new-1")).toBe("コード");
    await waitFor(async () =>
      expect(await plan(host)).toMatchObject({
        membership: { a: id, "new-1": id },
        rows: { "new-1": 1 },
      }),
    );
    expect(host.openTask).not.toHaveBeenCalled();
    const day = await host.server.call(
      "viewer",
      "GET",
      `${P}/history/2026-12-15`,
    );
    expect(day.body.map((e: { reason: string }) => e.reason)).toContain(
      "create",
    );
  });

  it("puts it below the Sprints in the first open column", async () => {
    const host = fakeHost({
      tasks: [task("a", "2026-12-14", "2026-12-18")],
      columns: [
        { id: "c1", name: "Done", slug: "done", isFinal: true },
        { id: "c2", name: "Doing", slug: "doing", isFinal: false },
      ],
    });
    await addSprint(host, "S", "2027-01-11", "2027-02-05");
    await openGantt("a");
    createTask({ where: "No Sprint" });
    await waitFor(() => expect(created(host)).toBeTruthy());
    expect(created(host)).toMatchObject({
      status: "doing",
      startDate: iso("2026-12-15"),
      dueDate: iso("2026-12-15"),
      assigneeId: null,
    });
    expect(host.works.has("new-1")).toBe(false);
    await waitFor(async () =>
      expect((await plan(host)).rows).toEqual({ "new-1": 1 }),
    );
    expect((await plan(host)).membership).toEqual({});
  });

  it("falls back to the first column, or to-do when the board has none", async () => {
    const finals = COLUMNS.map((c) => ({ ...c, isFinal: true }));
    const host = fakeHost({
      tasks: [task("a", "2026-12-14", "2026-12-18")],
      columns: finals,
    });
    const view = await openGantt("a");
    createTask();
    await waitFor(() => expect(created(host)?.status).toBe(COLUMNS[0]?.slug));
    view.unmount();

    const bare = fakeHost({
      tasks: [task("a", "2026-12-14", "2026-12-18")],
      columns: [],
    });
    await openGantt("a");
    createTask();
    await waitFor(() => expect(created(bare)?.status).toBe("to-do"));
  });

  it("can be cancelled, and asks for a name and at least one day", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    const dialog = createTask({ name: "  " });
    expect(
      within(dialog).getByRole("button", { name: "Create" }),
    ).toHaveProperty("disabled", true);
    const days = within(dialog).getByLabelText(
      "Working days",
    ) as HTMLInputElement;
    fireEvent.change(days, { target: { value: "0" } });
    expect(days.value).toBe("1");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(host.tasks()).toHaveLength(1);
  });

  it("stays open and says so when the task could not be created", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    host.fail(`POST /task/${PROJECT}`);
    await openGantt("a");
    createTask();
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Could not save the change. Try again.",
      ),
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("creates the task even when the history entry fails", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    host.fail(`POST ${P}/history`);
    await openGantt("a");
    createTask();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(created(host)).toBeTruthy();
    expect(host.toast.error).not.toHaveBeenCalled();
  });
});

describe("creating a sub-task", () => {
  it("links it to the parent, in a free lane, with the parent's 種別", async () => {
    const host = fakeHost({
      tasks: [
        task("parent", "2026-12-14", "2026-12-31"),
        task("kid", "2026-12-15", "2026-12-16"),
      ],
      relations: [subtask("parent", "kid")],
      kinds: { parent: "テーマ" },
    });
    await addSprint(host, "S", "2026-12-14", "2027-01-08", ["parent"]);
    await openGantt("parent");
    createTask({ where: "Sub-task of parent", days: 2 });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(host.relations).toContainEqual(subtask("parent", "new-1"));
    expect(host.kinds.get("new-1")).toBe("テーマ");
    expect(created(host)).toMatchObject({
      startDate: iso("2026-12-15"),
      dueDate: iso("2026-12-16"),
    });
    await waitFor(async () =>
      expect((await plan(host)).lanes).toEqual({ "new-1": 1 }),
    );
  });

  it("leaves 種別 empty when the parent has none", async () => {
    const host = fakeHost({
      tasks: [task("parent", "2026-12-14", "2026-12-31")],
      kinds: {},
    });
    await openGantt("parent");
    createTask({ where: "Sub-task of parent" });
    await waitFor(() => expect(created(host)).toBeTruthy());
    expect(host.kinds.has("new-1")).toBe(false);
  });
});

describe("useCreateTask before the plan is loaded", () => {
  it("creates the task and leaves the plan alone", async () => {
    const host = fakeHost();
    const id = await addSprint(host, "S", "2026-12-14", "2027-01-08");
    const { result } = renderHook(() => useCreateTask(PROJECT), {
      wrapper: queryWrapper().wrapper,
    });
    expect(
      await result.current({
        title: "t",
        start: dayFromYmd("2026-12-15"),
        end: dayFromYmd("2026-12-16"),
        where: { kind: "item", sprintId: id },
        slot: 0,
        status: "to-do",
        assigneeId: null,
        fields: [],
      }),
    ).toBe(true);
    expect(created(host)).toBeTruthy();
    expect((await plan(host)).membership).toEqual({});
  });
});
