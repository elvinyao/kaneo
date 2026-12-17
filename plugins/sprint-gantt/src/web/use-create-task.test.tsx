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
import {
  addSprint,
  openGantt,
  select,
  setupGanttTests,
  shape,
  timeline,
} from "./test-gantt.js";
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

// Picks a place in the searchable "Put in" list.
function putIn(form: HTMLElement, text: string) {
  fireEvent.click(within(form).getByRole("button", { name: "Put in" }));
  fireEvent.click(within(form).getByRole("button", { name: text }));
}

type Fill = {
  name?: string;
  where?: string;
  kind?: string;
  work?: string;
  days?: number;
  assignee?: string;
};
// Fills in the permanent inline create bar and submits it.
function createTask(fill: Fill = {}) {
  const form = screen.getByRole("form", { name: "New task" });
  const field = (name: string) => within(form).getByLabelText(name);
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
  if (fill.where !== undefined) putIn(form, fill.where);
  choose("種別", fill.kind);
  choose("作業", fill.work);
  choose("Assignee", fill.assignee);
  if (fill.days !== undefined)
    fireEvent.change(field("Working days"), { target: { value: fill.days } });
  fireEvent.click(within(form).getByRole("button", { name: "Add" }));
  return form;
}

describe("creating from the inline bar", () => {
  it("puts it in today's Sprint, from today, and keeps the pickers for the next task", async () => {
    const host = fakeHost({
      tasks: [task("a", "2026-12-14", "2026-12-15")],
      members: [{ id: "u1", name: "Tanaka" }],
      works: {},
      workOptions: ["調査", "コード"],
    });
    const id = await addSprint(host, "S", "2026-12-14", "2027-01-08", ["a"]);
    await openGantt("a");
    const form = createTask({ days: 2, work: "コード", assignee: "Tanaka" });

    await waitFor(() =>
      expect(
        (within(form).getByLabelText("Task name") as HTMLInputElement).value,
      ).toBe(""),
    );
    // Only the name clears so the next task can be added straight away.
    expect(
      (within(form).getByLabelText("作業") as HTMLSelectElement).value,
    ).toBe("コード");
    expect(
      (within(form).getByLabelText("Assignee") as HTMLSelectElement).value,
    ).toBe("u1");
    expect(created(host)).toMatchObject({
      title: "Write it",
      status: "to-do",
      startDate: iso("2026-12-15"),
      dueDate: iso("2026-12-16"),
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
      dueDate: iso("2026-12-17"),
      assigneeId: null,
    });
    expect(host.works.has("new-1")).toBe(false);
    // "a" was never placed; it keeps its row above the new task.
    await waitFor(async () =>
      expect((await plan(host)).rows).toEqual({ a: 0, "new-1": 1 }),
    );
    expect((await plan(host)).membership).toEqual({});
  });

  it("keeps the row of a task the filters hide, and adds the new one below", async () => {
    const host = fakeHost({
      tasks: [
        task("h", "2026-12-14", "2026-12-15"),
        task("a", "2026-12-14", "2026-12-16"),
      ],
      hidden: ["h"],
    });
    const id = await addSprint(host, "S", "2026-12-14", "2027-01-08", [
      "h",
      "a",
    ]);
    await host.server.call("owner", "PUT", `${P}/arrangement`, {
      rev: (await plan(host)).rev,
      membership: { h: id, a: id },
      rows: { h: 0, a: 1 },
      lanes: {},
    });
    await openGantt("a");
    createTask();
    await waitFor(async () =>
      expect((await plan(host)).rows).toHaveProperty("new-1"),
    );
    const saved = await plan(host);
    expect(saved.rows).toEqual({ h: 0, a: 1, "new-1": 2 });
    expect(saved.membership).toEqual({ h: id, a: id, "new-1": id });
  });

  it("puts the new task below a hidden task at the bottom of its Sprint", async () => {
    const host = fakeHost({
      tasks: [
        task("a", "2026-12-14", "2026-12-16"),
        task("h", "2026-12-14", "2026-12-15"),
      ],
      hidden: ["h"],
    });
    const id = await addSprint(host, "S", "2026-12-14", "2027-01-08", [
      "a",
      "h",
    ]);
    await host.server.call("owner", "PUT", `${P}/arrangement`, {
      rev: (await plan(host)).rev,
      membership: { a: id, h: id },
      rows: { a: 0, h: 1 },
      lanes: {},
    });
    await openGantt("a");
    createTask();
    await waitFor(async () =>
      expect((await plan(host)).rows).toHaveProperty("new-1"),
    );
    const saved = await plan(host);
    expect(saved.rows).toEqual({ a: 0, h: 1, "new-1": 2 });
    expect(saved.membership).toEqual({ a: id, h: id, "new-1": id });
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

  it("asks for a name and at least one day, and ignores blank submits", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    const form = createTask({ name: "  " });
    expect(within(form).getByRole("button", { name: "Add" })).toHaveProperty(
      "disabled",
      true,
    );
    fireEvent.submit(form);
    const days = within(form).getByLabelText(
      "Working days",
    ) as HTMLInputElement;
    expect(days.value).toBe("3");
    fireEvent.change(days, { target: { value: "0" } });
    fireEvent.blur(days);
    expect(days.value).toBe("1");
    fireEvent.change(days, { target: { value: "999" } });
    fireEvent.blur(days);
    expect(days.value).toBe("250");
    expect(host.tasks()).toHaveLength(1);
  });

  it("lets the working days be cleared and retyped", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    const form = screen.getByRole("form", { name: "New task" });
    const days = within(form).getByLabelText(
      "Working days",
    ) as HTMLInputElement;
    fireEvent.change(days, { target: { value: "" } });
    expect(days.value).toBe("");
    fireEvent.change(days, { target: { value: "5" } });
    expect(days.value).toBe("5");
    createTask();
    await waitFor(() => expect(created(host)).toBeTruthy());
    expect(created(host)).toMatchObject({
      startDate: iso("2026-12-15"),
      dueDate: iso("2026-12-21"),
    });
  });

  it("aims at the selected task only while it stays selected", async () => {
    const host = fakeHost({
      tasks: [
        task("a", "2026-12-14", "2026-12-18"),
        task("b", "2026-12-14", "2026-12-18"),
      ],
    });
    await addSprint(host, "S", "2026-12-14", "2027-01-08", ["a", "b"]);
    await openGantt("a");
    const form = screen.getByRole("form", { name: "New task" });
    const place = () =>
      within(form).getByRole("button", { name: "Put in" }).textContent;
    expect(place()).toBe("S (top level)");
    select(shape("bar", "a"));
    expect(place()).toBe("Sub-task of a");
    fireEvent.keyDown(timeline(), { key: "Escape" });
    expect(place()).toBe("S (top level)");

    // A place picked in the list stays after the selection goes.
    select(shape("bar", "a"));
    putIn(form, "No Sprint");
    expect(place()).toBe("No Sprint");
    fireEvent.keyDown(timeline(), { key: "Escape" });
    expect(place()).toBe("No Sprint");
    select(shape("bar", "b"));
    expect(place()).toBe("Sub-task of b");
  });

  it("keeps the typed name and says so when the task could not be created", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    host.fail(`POST /task/${PROJECT}`);
    await openGantt("a");
    const form = createTask({ name: "Keep me" });
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Could not save the change. Try again.",
      ),
    );
    expect(
      (within(form).getByLabelText("Task name") as HTMLInputElement).value,
    ).toBe("Keep me");
  });

  it("creates the task even when the history entry fails", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    host.fail(`POST ${P}/history`);
    await openGantt("a");
    const form = createTask();
    await waitFor(() =>
      expect(
        (within(form).getByLabelText("Task name") as HTMLInputElement).value,
      ).toBe(""),
    );
    expect(created(host)).toBeTruthy();
    expect(host.toast.error).not.toHaveBeenCalled();
  });

  it("falls back to No Sprint when the picked Sprint is deleted", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await addSprint(host, "S", "2026-12-14", "2027-01-08");
    await openGantt("a");
    fireEvent.click(
      screen.getAllByRole("button", { name: "S" }).at(-1) as HTMLElement,
    );
    const dialog = screen.getByRole("dialog", { name: "Sprint" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Delete Sprint, keep its tasks",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    createTask({ name: "After" });
    await waitFor(() => expect(created(host)).toBeTruthy());
    expect((await plan(host)).membership).toEqual({});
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
    const form = createTask({ where: "Sub-task of parent", days: 2 });
    await waitFor(() =>
      expect(
        (within(form).getByLabelText("Task name") as HTMLInputElement).value,
      ).toBe(""),
    );
    expect(host.relations).toContainEqual(subtask("parent", "new-1"));
    expect(host.kinds.get("new-1")).toBe("テーマ");
    expect(created(host)).toMatchObject({
      startDate: iso("2026-12-15"),
      dueDate: iso("2026-12-16"),
    });
    await waitFor(async () =>
      expect((await plan(host)).lanes).toEqual({ kid: 0, "new-1": 1 }),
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

  it("lets admins pick 種別 for a top-level task and hides it for a sub-task", async () => {
    const host = fakeHost({
      tasks: [task("parent", "2026-12-14", "2026-12-31")],
      kinds: { parent: "テーマ" },
      kindOptions: ["テーマ", "一時タスク"],
    });
    await openGantt("parent");
    const form = createTask({ name: "Adhoc", kind: "一時タスク" });
    await waitFor(() =>
      expect(
        (within(form).getByLabelText("Task name") as HTMLInputElement).value,
      ).toBe(""),
    );
    expect(host.kinds.get("new-1")).toBe("一時タスク");

    expect(within(form).getByLabelText("種別")).toBeTruthy();
    putIn(form, "Sub-task of parent");
    expect(within(form).queryByLabelText("種別")).toBeNull();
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
        shown: { membership: {}, rows: {}, lanes: {} },
      }),
    ).toBe(true);
    expect(created(host)).toBeTruthy();
    expect((await plan(host)).membership).toEqual({});
  });
});
