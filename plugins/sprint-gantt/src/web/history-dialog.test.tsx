// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";
import { time } from "./history-format.js";
import {
  addSprint,
  dragBy,
  NOW,
  openGantt,
  setupGanttTests,
  shape,
} from "./test-gantt.js";
import {
  fakeHost,
  type Host,
  iso,
  PROJECT,
  subtask,
  task,
} from "./test-host.js";

setupGanttTests();

const P = `/projects/${PROJECT}`;
const members = [{ id: "user-owner", name: "Tanaka" }];

const openHistory = async () => {
  fireEvent.click(screen.getByRole("button", { name: "History" }));
  return screen.findByRole("dialog", { name: "History" });
};
const dailySaved = (host: Host) =>
  waitFor(async () => {
    const list = await host.server.call("viewer", "GET", `${P}/versions`);
    expect(list.body).not.toHaveLength(0);
  });

describe("versions", () => {
  it("lists versions newest first and saves a named one", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    await dailySaved(host);
    const dialog = await openHistory();
    const versions = within(dialog).getByRole("region", { name: "Versions" });
    expect(await within(versions).findByText("12/15")).toBeTruthy();

    const name = within(dialog).getByRole("textbox", { name: "Version name" });
    const save = within(dialog).getByRole("button", { name: "Save" });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(name, { target: { value: "   " } });
    fireEvent.submit(name.closest("form") as HTMLFormElement);
    fireEvent.change(name, { target: { value: " Before review " } });
    fireEvent.click(save);
    await within(versions).findByText("Before review");
    expect(
      within(within(versions).getByRole("list"))
        .getAllByRole("button")
        .map((b) => b.firstChild?.textContent),
    ).toEqual(["Before review", "12/15"]);
    expect((name as HTMLInputElement).value).toBe("");

    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("gives viewers the lists but no way to save or restore", async () => {
    const host = fakeHost({
      role: "viewer",
      tasks: [task("a", "2026-12-14", "2026-12-18")],
    });
    await host.server.call("member", "POST", `${P}/history`, {
      reason: "drag",
      tasks: [
        {
          id: "a",
          title: "a",
          from: { start: "2026-12-07", end: "2026-12-11" },
          to: { start: "2026-12-14", end: "2026-12-18" },
        },
      ],
    });
    await openGantt("a");
    const dialog = await openHistory();
    await within(dialog).findByText("12/7–12/11 → 12/14–12/18");
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    expect(
      within(dialog).queryByRole("button", { name: "Restore these dates" }),
    ).toBeNull();
  });
});

describe("change log", () => {
  async function seed(host: Host) {
    vi.setSystemTime(new Date("2026-12-14T03:00:00Z"));
    await host.server.call("member", "POST", `${P}/history`, {
      reason: "drag",
      tasks: [
        {
          id: "a",
          title: "Alpha",
          from: { start: "2026-12-07", end: "2026-12-11" },
          to: { start: "2026-12-14", end: "2026-12-18" },
        },
      ],
    });
    vi.setSystemTime(NOW);
    await addSprint(host, "S", "2026-12-14", "2027-01-08");
    // A minute later, so the two entries keep their order.
    vi.setSystemTime(NOW.getTime() + 60_000);
    await host.server.call("member", "POST", `${P}/history`, {
      reason: "create",
      tasks: [
        {
          id: "gone",
          title: "Gone",
          from: null,
          to: { start: "2026-12-14", end: "2026-12-16" },
        },
        {
          id: "nameless",
          title: "",
          from: { start: null, end: "2026-12-10" },
          to: { start: "2026-12-14", end: null },
        },
      ],
    });
    vi.setSystemTime(NOW);
    // An entry from before empty saves were skipped.
    await host.server.storage.set(`log:${PROJECT}:2026-12-15:0`, {
      id: "0",
      at: "2026-12-15T00:00:00.000Z",
      userId: null,
      reason: "drag",
      tasks: [],
    });
  }

  it("shows each day's changes newest first, in words", async () => {
    const host = fakeHost({
      tasks: [task("a", "2026-12-14", "2026-12-18")],
      members,
    });
    await seed(host);
    await openGantt("a");
    const dialog = await openHistory();
    const changes = within(dialog).getByRole("region", { name: "Changes" });
    const days = await within(changes).findAllByRole("button", {
      pressed: false,
    });
    expect(days.map((d) => d.textContent)).toEqual(["12/14"]);
    expect(
      within(changes).getByRole("button", { pressed: true }).textContent,
    ).toBe("12/15");

    const entries = await within(changes).findAllByRole("listitem");
    expect(entries).toHaveLength(2);
    expect(entries[0]?.textContent).toContain("Gone");
    expect(entries[0]?.textContent).toContain("— → 12/14–12/16");
    expect(entries[0]?.textContent).toContain("—…–12/10 → 12/14–…");
    expect(entries[1]?.textContent).toContain("Tanaka");
    expect(entries[1]?.textContent).toContain("Sprint S added");
    // Neither a new task nor an open start can be put back.
    expect(
      within(changes).queryByRole("button", { name: "Restore these dates" }),
    ).toBeNull();

    fireEvent.click(days[0] as HTMLElement);
    await within(changes).findByText("12/7–12/11 → 12/14–12/18");
    // Today's title wins over the one saved in the log.
    expect(within(changes).getByText("a")).toBeTruthy();
  });

  it("puts one task back to its earlier dates", async () => {
    const host = fakeHost({
      tasks: [task("a", "2026-12-14", "2026-12-18")],
      members,
    });
    await seed(host);
    await openGantt("a");
    const dialog = await openHistory();
    fireEvent.click(
      await within(dialog).findByRole("button", { name: "12/14" }),
    );
    fireEvent.click(
      await within(dialog).findByRole("button", {
        name: "Restore these dates",
      }),
    );
    await waitFor(() =>
      expect(host.updateTask).toHaveBeenCalledWith("a", {
        startDate: iso("2026-12-07"),
        dueDate: iso("2026-12-11"),
      }),
    );
  });

  it("shows parent moves and lets admins restore them without creating cycles", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [
        task("p", "2026-12-14", "2026-12-25"),
        task("q", "2026-12-14", "2026-12-25"),
        task("k", "2026-12-15", "2026-12-16"),
        task("r", "2026-12-15", "2026-12-16"),
        task("sub", "2026-12-15", "2026-12-16"),
      ],
      relations: [subtask("q", "k"), subtask("p", "sub")],
    });
    await host.server.call("owner", "POST", `${P}/history`, {
      reason: "parent",
      tasks: [],
      parents: [
        {
          id: "k",
          title: "k",
          from: { id: "p", title: "p" },
          to: { id: "q", title: "q" },
        },
        // Currently top level: restoring puts r back under p.
        {
          id: "r",
          title: "r",
          from: { id: "p", title: "p" },
          to: null,
        },
        // Already at top level: clicking restore is a no-op.
        {
          id: "q",
          title: "q",
          from: null,
          to: { id: "p", title: "p" },
        },
        // p has sub-task `sub`: cannot be put under q (would make 3 levels).
        {
          id: "p",
          title: "p",
          from: { id: "q", title: "q" },
          to: null,
        },
      ],
    });
    await openGantt("p");
    const dialog = await openHistory();
    expect(await within(dialog).findByText("p → q")).toBeTruthy();
    expect(within(dialog).getByText("(top level) → p")).toBeTruthy();
    expect(within(dialog).getByText("q → (top level)")).toBeTruthy();
    const buttons = within(dialog).getAllByRole("button", {
      name: "Put back under the earlier parent",
    });
    fireEvent.click(buttons[2] as HTMLElement);
    fireEvent.click(buttons[3] as HTMLElement);
    expect(host.relations).toEqual([subtask("q", "k"), subtask("p", "sub")]);
    fireEvent.click(buttons[0] as HTMLElement);
    fireEvent.click(buttons[1] as HTMLElement);
    await waitFor(() =>
      expect(host.relations).toEqual(
        expect.arrayContaining([subtask("p", "k"), subtask("p", "r")]),
      ),
    );
  });
});

describe("moves and archiving", () => {
  it("names where a task went, and puts it back there", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [
        task("a", "2026-12-14", "2026-12-15"),
        task("b", "2026-12-17", "2026-12-18"),
        task("p", "2026-12-14", "2026-12-25"),
        task("k", "2026-12-15", "2026-12-16"),
        task("j", "2026-12-15", "2026-12-18"),
      ],
      relations: [subtask("p", "k"), subtask("p", "j")],
    });
    const sprint = await addSprint(host, "S", "2026-12-14", "2027-01-08");
    await host.server.call("owner", "PUT", `${P}/arrangement`, {
      rev: 1,
      membership: {},
      rows: { b: 0, a: 1, p: 2 },
      lanes: { k: 0, j: 1 },
    });
    // A minute apart, so they stay two entries.
    vi.setSystemTime(NOW.getTime() + 60_000);
    await host.server.call("owner", "POST", `${P}/history`, {
      reason: "move",
      tasks: [],
      moved: [
        {
          id: "a",
          title: "a",
          from: { frameId: null, row: 0 },
          to: { frameId: null, row: 1 },
        },
        {
          id: "gone",
          title: "Gone",
          from: { frameId: sprint, row: 0 },
          to: { frameId: "old-sprint", row: 2 },
        },
      ],
    });
    vi.setSystemTime(NOW.getTime() + 180_000);
    await host.server.call("owner", "POST", `${P}/history`, {
      reason: "move",
      tasks: [],
      moved: [
        {
          id: "k",
          title: "k",
          from: { parentId: "p", lane: 2 },
          to: { parentId: "p", lane: 0 },
        },
      ],
    });
    vi.setSystemTime(NOW);
    await openGantt("a");
    const dialog = await openHistory();
    expect(
      await within(dialog).findByText("No Sprint, row 1 → No Sprint, row 2"),
    ).toBeTruthy();
    expect(within(dialog).getByText("S, row 1 → —, row 3")).toBeTruthy();
    expect(within(dialog).getByText("p, lane 3 → p, lane 1")).toBeTruthy();
    // A task no longer on the gantt cannot be put back.
    expect(within(dialog).getByText("no longer on the gantt")).toBeTruthy();
    expect(
      within(dialog).getAllByRole("button", { name: "Put back where it was" }),
    ).toHaveLength(2);
    // Each restore is itself logged, so find the button by its line.
    const putBack = (line: string) =>
      fireEvent.click(
        within(
          within(dialog).getByText(line).closest(".ksg-row") as HTMLElement,
        ).getByRole("button", { name: "Put back where it was" }),
      );
    vi.setSystemTime(NOW.getTime() + 600_000);
    // k goes back below j, which overlaps it.
    putBack("p, lane 3 → p, lane 1");
    await waitFor(async () =>
      expect(
        (await host.server.call("owner", "GET", `${P}/plan`)).body.lanes,
      ).toMatchObject({ k: 1, j: 0 }),
    );
    putBack("No Sprint, row 1 → No Sprint, row 2");
    await waitFor(async () =>
      expect(
        (await host.server.call("owner", "GET", `${P}/plan`)).body.rows,
      ).toMatchObject({ a: 0, b: 1 }),
    );
    vi.setSystemTime(NOW);
  });

  it("offers no put-back for a move of a task the filters hide", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [
        task("a", "2026-12-14", "2026-12-15"),
        task("h", "2026-12-17", "2026-12-18"),
      ],
      hidden: ["h"],
    });
    await host.server.call("owner", "POST", `${P}/history`, {
      reason: "move",
      tasks: [],
      moved: [
        {
          id: "h",
          title: "h",
          from: { frameId: null, row: 0 },
          to: { frameId: null, row: 1 },
        },
      ],
    });
    await openGantt("a");
    const dialog = await openHistory();
    expect(
      await within(dialog).findByText("No Sprint, row 1 → No Sprint, row 2"),
    ).toBeTruthy();
    expect(
      within(dialog).queryByRole("button", { name: "Put back where it was" }),
    ).toBeNull();
    expect(within(dialog).getByText("hidden by the filters")).toBeTruthy();
  });

  it("says a moved task without dates is not on the gantt, filters or not", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [task("a", "2026-12-14", "2026-12-15"), task("u", null, null)],
    });
    await host.server.call("owner", "POST", `${P}/history`, {
      reason: "move",
      tasks: [],
      moved: [
        {
          id: "u",
          title: "u",
          from: { frameId: null, row: 0 },
          to: { frameId: null, row: 1 },
        },
      ],
    });
    await openGantt("a");
    const dialog = await openHistory();
    expect(
      await within(dialog).findByText("no dates, so not on the gantt"),
    ).toBeTruthy();
    expect(within(dialog).queryByText("hidden by the filters")).toBeNull();
    expect(
      within(dialog).queryByRole("button", { name: "Put back where it was" }),
    ).toBeNull();
  });

  it("shows archiving, and puts back a task that is still archived", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [
        task("a", "2026-12-14", "2026-12-15"),
        task("z", "2026-12-14", "2026-12-15", { status: "archived" }),
      ],
    });
    for (const [reason, id, minute] of [
      ["archive", "z", 0],
      ["archive", "a", 2],
      ["unarchive", "a", 4],
    ] as const) {
      vi.setSystemTime(NOW.getTime() + minute * 60_000);
      await host.server.call("owner", "POST", `${P}/history`, {
        reason,
        tasks: [],
        archived: [{ id, title: id, status: "to-do" }],
      });
    }
    vi.setSystemTime(NOW);
    await openGantt("a");
    const dialog = await openHistory();
    expect(await within(dialog).findByText("put back")).toBeTruthy();
    expect(within(dialog).getAllByText("archived")).toHaveLength(2);
    // Only z is still archived, so only z offers to come back.
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Put back on the gantt" }),
    );
    await waitFor(() =>
      expect(host.tasks().find((x) => x.id === "z")?.status).toBe("to-do"),
    );
  });
});

describe("entries Kaneo or older versions wrote", () => {
  it("show no name for changes nobody made in the gantt", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    const plan = (await host.server.call("viewer", "GET", `${P}/plan`)).body;
    await host.server.storage.set(`logdays:${PROJECT}`, ["2026-12-15"]);
    await host.server.storage.set(`log:${PROJECT}:2026-12-15:1`, {
      id: "1",
      at: "2026-12-15T01:00:00.000Z",
      userId: null,
      reason: "dueDate",
      tasks: [
        {
          id: "a",
          title: "a",
          from: { start: null, end: "2026-12-17" },
          to: { start: null, end: "2026-12-18" },
        },
      ],
    });
    await host.server.storage.set(`log:${PROJECT}:2026-12-15:2`, {
      id: "2",
      at: "2026-12-15T02:00:00.000Z",
      userId: "someone-gone",
      reason: "plan",
      tasks: [],
      plan: {
        before: plan,
        after: { ...plan, statusGroups: { done: "done" } },
      },
    });
    await openGantt("a");
    const dialog = await openHistory();
    const changes = within(dialog).getByRole("region", { name: "Changes" });
    const [colours, due] = await within(changes).findAllByRole("listitem");
    // When, and no name: unknown members and Kaneo itself have none.
    const stamp = (li: HTMLElement | undefined) =>
      li?.querySelector(".ksg-muted")?.textContent;
    expect(colours?.textContent).toContain("Status colours changed");
    expect(stamp(colours)).toBe(`${time("2026-12-15T02:00:00.000Z")} `);
    expect(due?.textContent).toContain("…–12/17 → …–12/18");
    expect(stamp(due)).toBe(`${time("2026-12-15T01:00:00.000Z")} `);
  });
});

describe("looking at a past version", () => {
  async function pastVersion(role: "member" | "owner") {
    const host = fakeHost({
      role,
      tasks: [
        task("a", "2026-12-14", "2026-12-18"),
        task("parent", "2026-12-14", "2026-12-31"),
        task("kid", "2026-12-15", "2026-12-16"),
      ],
      relations: [subtask("parent", "kid")],
    });
    await addSprint(host, "S", "2026-12-14", "2027-01-08", ["a"]);
    await host.server.call("owner", "POST", `${P}/versions`, {
      name: "v1",
      tasks: {
        a: { title: "a", start: "2026-12-14", end: "2026-12-18" },
        parent: { title: "parent", start: "2026-12-14", end: "2026-12-31" },
        kid: { title: "kid", start: "2026-12-21", end: "2026-12-22" },
        gone: { title: "Gone", start: "2026-12-01", end: "2026-12-02" },
      },
      parents: { kid: "parent" },
    });
    // Since then: the Sprint was deleted and "a" moved.
    await host.server.call(
      "owner",
      "DELETE",
      `${P}/sprints/${
        (await host.server.call("owner", "GET", `${P}/plan`)).body.sprints[0].id
      }?rev=2`,
    );
    await host.updateTask("a", {
      startDate: iso("2026-12-16"),
      dueDate: iso("2026-12-20"),
    });
    host.updateTask.mockClear();
    await openGantt("a");
    const dialog = await openHistory();
    fireEvent.click(await within(dialog).findByRole("button", { name: /v1/ }));
    return host;
  }

  it("is read-only and marks the tasks whose dates differ", async () => {
    const host = await pastVersion("member");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("…")).toBeTruthy();
    await waitFor(() =>
      expect(document.querySelector(".ksg-past")?.textContent).toBe("v1"),
    );
    expect(await screen.findByText("Gone")).toBeTruthy();
    for (const name of [
      "Restore this version",
      "Restore these dates",
      "Back to now",
    ])
      expect(screen.queryAllByRole("button", { name })).toHaveLength(
        name === "Back to now" ? 1 : 0,
      );
    fireEvent.click(screen.getByRole("button", { name: "Back to now" }));
    expect(screen.queryByText("Gone")).toBeNull();
    expect(host.updateTask).not.toHaveBeenCalled();
  });

  it("lets admins put back one row, sub-tasks included", async () => {
    const host = await pastVersion("owner");
    expect(await screen.findByText("Gone")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sprint" })).toBeNull();
    expect(document.querySelector("[data-hit=handle]")).toBeNull();
    // "a" moved since, and so did the sub-task in parent's row. "Gone" was
    // deleted, so there is nothing to restore.
    const restores = () =>
      screen.getAllByRole("button", { name: "Restore these dates" });
    expect(restores()).toHaveLength(2);
    fireEvent.click(restores()[0] as HTMLElement);
    await waitFor(() =>
      expect(host.updateTask).toHaveBeenCalledWith("a", {
        startDate: iso("2026-12-14"),
        dueDate: iso("2026-12-18"),
      }),
    );
    // Back in place, "a" has nothing left to restore.
    await waitFor(() => expect(restores()).toHaveLength(1));
    fireEvent.click(restores()[0] as HTMLElement);
    await waitFor(() =>
      expect(host.updateTask).toHaveBeenCalledWith("kid", {
        startDate: iso("2026-12-21"),
        dueDate: iso("2026-12-22"),
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Back to now" }));
    expect(screen.getByRole("button", { name: "Sprint" })).toBeTruthy();
  });

  it("lets admins restore the whole version, Sprints included", async () => {
    const host = await pastVersion("owner");
    expect(screen.queryByRole("button", { name: "Status colours" })).toBeNull();
    fireEvent.click(
      await screen.findByRole("button", { name: "Restore this version" }),
    );
    // A second click, naming how many tasks change: "a" and "kid".
    expect(host.updateTask).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Replace the current plan (2 task(s) change)",
      }),
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Sprint" })).toBeTruthy(),
    );
    expect(host.updateTask).toHaveBeenCalledWith("a", {
      startDate: iso("2026-12-14"),
      dueDate: iso("2026-12-18"),
    });
    expect(host.updateTask).toHaveBeenCalledWith("kid", {
      startDate: iso("2026-12-21"),
      dueDate: iso("2026-12-22"),
    });
    const plan = (await host.server.call("viewer", "GET", `${P}/plan`)).body;
    expect(plan.sprints.map((s: { name: string }) => s.name)).toEqual(["S"]);
    // Today's plan was kept as a version first, so the restore can be undone.
    const saved = (await host.server.call("viewer", "GET", `${P}/versions`))
      .body as { name: string | null }[];
    expect(saved.map((v) => v.name)).toContain("Before restoring v1");
  });

  it("restores nothing when today's plan cannot be kept first", async () => {
    const host = await pastVersion("owner");
    host.fail(`POST ${P}/versions`);
    fireEvent.click(
      await screen.findByRole("button", { name: "Restore this version" }),
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Replace the current plan (2 task(s) change)",
      }),
    );
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Could not save the change. Try again.",
      ),
    );
    expect(host.updateTask).not.toHaveBeenCalled();
    expect(document.querySelector(".ksg-past")?.textContent).toBe("v1");
  });

  it("shows and restores saved parent links when restoring a version", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [
        task("p", "2026-12-14", "2026-12-25"),
        task("k", "2026-12-15", "2026-12-16"),
      ],
      relations: [],
    });
    await host.server.call("owner", "POST", `${P}/versions`, {
      name: "nested",
      tasks: {
        p: { title: "p", start: "2026-12-14", end: "2026-12-25" },
        k: { title: "k", start: "2026-12-15", end: "2026-12-16" },
      },
      parents: { k: "p" },
    });
    await openGantt("p");
    expect(shape("bar", "k").dataset.container).toBe("");
    const dialog = await openHistory();
    fireEvent.click(
      await within(dialog).findByRole("button", { name: /nested/ }),
    );
    await waitFor(() => expect(shape("bar", "k").dataset.container).toBe("p"));
    fireEvent.click(
      await screen.findByRole("button", { name: "Restore this version" }),
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Replace the current plan (1 task(s) change)",
      }),
    );
    await waitFor(() =>
      expect(host.relations).toContainEqual(subtask("p", "k")),
    );
  });

  // Opens version v1 and restores all of it, whatever the count it names.
  async function restoreV1() {
    await openGantt("a");
    const dialog = await openHistory();
    fireEvent.click(await within(dialog).findByRole("button", { name: /v1/ }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Restore this version" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /^Replace the current plan/ }),
    );
    await waitFor(() => expect(document.querySelector(".ksg-past")).toBeNull());
  }

  it("restores and keeps first the dates of tasks the filters hide", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [
        task("a", "2026-12-14", "2026-12-18"),
        task("h", "2026-12-16", "2026-12-22"),
      ],
      hidden: ["h"],
    });
    await host.server.call("owner", "POST", `${P}/versions`, {
      name: "v1",
      tasks: {
        a: { title: "a", start: "2026-12-14", end: "2026-12-18" },
        h: { title: "h", start: "2026-12-14", end: "2026-12-18" },
      },
      parents: {},
    });
    await restoreV1();
    expect(host.updateTask).toHaveBeenCalledWith("h", {
      startDate: iso("2026-12-14"),
      dueDate: iso("2026-12-18"),
    });
    const list = (await host.server.call("viewer", "GET", `${P}/versions`))
      .body as { id: string; name: string | null }[];
    const kept = list.find((v) => v.name === "Before restoring v1");
    const version = (
      await host.server.call("viewer", "GET", `${P}/versions/${kept?.id}`)
    ).body;
    expect(version.tasks).toMatchObject({
      h: { title: "h", start: "2026-12-16", end: "2026-12-22" },
    });
  });

  it("puts a sub-task back under a parent the filters hide, and nowhere else", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [
        task("a", "2026-12-14", "2026-12-18"),
        task("p1", "2026-12-14", "2026-12-25"),
        task("p2", "2026-12-14", "2026-12-25"),
        task("kid", "2026-12-15", "2026-12-16"),
      ],
      relations: [subtask("p1", "kid")],
      hidden: ["p2"],
    });
    await host.server.call("owner", "POST", `${P}/versions`, {
      name: "v1",
      tasks: {
        a: { title: "a", start: "2026-12-14", end: "2026-12-18" },
        p1: { title: "p1", start: "2026-12-14", end: "2026-12-25" },
        p2: { title: "p2", start: "2026-12-14", end: "2026-12-25" },
        kid: { title: "kid", start: "2026-12-15", end: "2026-12-16" },
      },
      parents: { kid: "p2" },
    });
    await restoreV1();
    expect(host.relations.filter((r) => r.targetTaskId === "kid")).toEqual([
      subtask("p2", "kid"),
    ]);
  });

  it("counts the tasks the filters hide among those a restore changes", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [
        task("a", "2026-12-14", "2026-12-18"),
        task("p", "2026-12-14", "2026-12-25"),
        task("h1", "2026-12-16", "2026-12-22"),
        task("h2", "2026-12-15", "2026-12-16"),
      ],
      hidden: ["h1", "h2"],
    });
    // h1 had other dates, and h2 was a sub-task of p.
    await host.server.call("owner", "POST", `${P}/versions`, {
      name: "v1",
      tasks: {
        a: { title: "a", start: "2026-12-14", end: "2026-12-18" },
        p: { title: "p", start: "2026-12-14", end: "2026-12-25" },
        h1: { title: "h1", start: "2026-12-14", end: "2026-12-18" },
        h2: { title: "h2", start: "2026-12-15", end: "2026-12-16" },
      },
      parents: { h2: "p" },
    });
    await openGantt("a");
    const dialog = await openHistory();
    fireEvent.click(await within(dialog).findByRole("button", { name: /v1/ }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Restore this version" }),
    );
    expect(
      screen.getByRole("button", {
        name: "Replace the current plan (2 task(s) change)",
      }),
    ).toBeTruthy();
  });

  it("stays on the version when its plan cannot be restored", async () => {
    const host = await pastVersion("owner");
    host.fail(`POST ${P}/plan/restore`);
    fireEvent.click(
      await screen.findByRole("button", { name: "Restore this version" }),
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Replace the current plan (2 task(s) change)",
      }),
    );
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Could not save the change. Try again.",
      ),
    );
    expect(document.querySelector(".ksg-past")?.textContent).toBe("v1");
  });

  it("switches versions and saves a named one straight from the toolbar", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    await dailySaved(host);
    fireEvent.click(screen.getByRole("button", { name: "Save version" }));
    const pop = screen.getByRole("dialog", { name: "Save version" });
    // Edits need no saving; this keeps a copy.
    expect(pop.textContent).toContain("Edits save on their own.");
    fireEvent.keyDown(pop, { key: "a" });
    expect(screen.getByRole("dialog", { name: "Save version" })).toBeTruthy();
    fireEvent.keyDown(pop, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Save version" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Save version" }));
    const open = screen.getByRole("dialog", { name: "Save version" });
    fireEvent.change(within(open).getByLabelText("Version name"), {
      target: { value: "Quick snap" },
    });
    fireEvent.click(within(open).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Save version" })).toBeNull(),
    );
    const picker = screen.getByLabelText("Versions") as HTMLSelectElement;
    await waitFor(() =>
      expect([...picker.options].map((o) => o.text)).toContain("Quick snap"),
    );
    const snap = [...picker.options].find((o) => o.text === "Quick snap");
    fireEvent.change(picker, { target: { value: snap?.value } });
    await waitFor(() =>
      expect(document.querySelector(".ksg-past")?.textContent).toBe(
        "Quick snap",
      ),
    );
    fireEvent.change(picker, { target: { value: "" } });
    expect(document.querySelector(".ksg-past")).toBeNull();
  });
});

describe("versions while Kaneo's filters hide tasks", () => {
  it("saves the hidden tasks in a version named from the toolbar", async () => {
    const host = fakeHost({
      tasks: [
        task("a", "2026-12-14", "2026-12-18"),
        task("h", "2026-12-16", "2026-12-17"),
      ],
      hidden: ["h"],
    });
    await openGantt("a");
    await dailySaved(host);
    fireEvent.click(screen.getByRole("button", { name: "Save version" }));
    const pop = screen.getByRole("dialog", { name: "Save version" });
    fireEvent.change(within(pop).getByLabelText("Version name"), {
      target: { value: "Snap" },
    });
    fireEvent.click(within(pop).getByRole("button", { name: "Save" }));
    const versions = async () =>
      (await host.server.call("viewer", "GET", `${P}/versions`)).body as {
        id: string;
        name: string | null;
      }[];
    await waitFor(async () =>
      expect((await versions()).map((v) => v.name)).toContain("Snap"),
    );
    const snap = (await versions()).find((v) => v.name === "Snap");
    const version = (
      await host.server.call("viewer", "GET", `${P}/versions/${snap?.id}`)
    ).body;
    expect(version.tasks).toEqual({
      a: { title: "a", start: "2026-12-14", end: "2026-12-18" },
      h: { title: "h", start: "2026-12-16", end: "2026-12-17" },
    });
  });
});

describe("daily snapshots", () => {
  it("names a daily version by its day", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    await dailySaved(host);
    const dialog = await openHistory();
    fireEvent.click(
      await within(dialog).findByRole("button", { name: /12\/15/ }),
    );
    expect(await screen.findByText("2026-12-15")).toBeTruthy();

    // Restoring it keeps today's plan first, named after the day.
    fireEvent.click(
      screen.getByRole("button", { name: "Restore this version" }),
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Replace the current plan (0 task(s) change)",
      }),
    );
    await waitFor(() => expect(document.querySelector(".ksg-past")).toBeNull());
    const saved = (await host.server.call("viewer", "GET", `${P}/versions`))
      .body as { name: string | null }[];
    expect(saved.map((v) => v.name)).toContain("Before restoring 2026-12-15");
  });

  it("shows a version's own dates right after a drag Kaneo has not shown yet", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    await dailySaved(host);
    const x = () => shape("bar", "a").getAttribute("x");
    const before = x();
    host.updateTask.mockImplementationOnce(async () => {});
    dragBy(shape("bar", "a"), 2);
    await waitFor(() => expect(host.updateTask).toHaveBeenCalled());
    expect(x()).not.toBe(before);
    const dialog = await openHistory();
    const versions = within(dialog).getByRole("region", { name: "Versions" });
    fireEvent.click(
      await within(versions).findByRole("button", { name: /12\/15/ }),
    );
    expect(await screen.findByText("2026-12-15")).toBeTruthy();
    expect(x()).toBe(before);
  });
});
