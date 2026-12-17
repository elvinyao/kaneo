// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";
import { NO_WORK, WORK_PALETTE } from "./colors.js";
import {
  addSprint,
  openGantt,
  renderGantt,
  select,
  shape,
  setupGanttTests,
} from "./test-gantt.js";
import { fakeHost, PROJECT, subtask, task } from "./test-host.js";

setupGanttTests();

const P = `/projects/${PROJECT}`;

const leftRows = () =>
  [...document.querySelectorAll(".ksg-left-head")].map((row) => [
    row.querySelector(".ksg-grow")?.textContent,
    row.querySelector(".ksg-col-who")?.textContent,
    row.querySelector(".ksg-col-days")?.textContent,
  ]);

describe("gantt rows", () => {
  it("stacks Sprints by date, keeps each top-level task on its own row, and expands lanes", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [
        task("theme", "2026-12-14", "2027-01-08", { assigneeName: "Sato" }),
        task("kid", "2026-12-15", "2026-12-16"),
        task("kid2", "2026-12-18", "2026-12-18", { assigneeName: "Ito" }),
        task("adhoc", "2027-01-11", "2027-01-12"),
        task("fix", "2027-01-12", "2027-01-12"),
        task("one", "2026-12-14", "2026-12-15"),
        task("two", "2026-12-17", "2026-12-18", { assigneeName: "Abe" }),
      ],
      relations: [
        subtask("theme", "kid"),
        subtask("theme", "kid2"),
        subtask("adhoc", "fix"),
      ],
      kinds: { theme: "テーマ", adhoc: "一時タスク" },
    });
    await addSprint(host, "Later", "2027-01-11", "2027-02-05", ["adhoc"]);
    await addSprint(host, "Now", "2026-12-14", "2027-01-08", ["theme"]);
    await openGantt("theme");

    const names = [...document.querySelectorAll(".ksg-left-group")].map(
      (g) => g.textContent,
    );
    expect(names).toEqual(["Now", "Later"]);
    // One row per top-level task, even when one and two do not overlap.
    expect(leftRows()).toEqual([
      ["theme", "Sato", "19"],
      // 1/11 is 成人の日.
      ["adhoc", "—", "1"],
      ["one", "—", "2"],
      ["two", "Abe", "2"],
    ]);
    // Sub-tasks are expanded in the left column by default and can be folded.
    expect(shape("bar", "kid").dataset.container).toBe("theme");
    expect(
      [...document.querySelectorAll(".ksg-left-kid")].map((row) =>
        [...row.children].map((cell) => cell.textContent),
      ),
    ).toEqual([
      ["kid／kid2", "—／Ito", "2／1"],
      ["fix", "—", "1"],
    ]);
    expect(screen.getByRole("button", { name: "Move kid" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Move kid2" })).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "theme", expanded: true }),
    );
    expect(document.querySelectorAll(".ksg-left-kid")).toHaveLength(1);
    fireEvent.click(
      screen.getByRole("button", { name: "theme", expanded: false }),
    );
    expect(document.querySelectorAll(".ksg-left-kid")).toHaveLength(2);

    expect(document.querySelector(".ksg-left-divider")).not.toBeNull();
    expect(shape("box", "theme").getAttribute("class")).toContain(
      "ksg-box--theme",
    );
    expect(shape("box", "adhoc").getAttribute("class")).toContain(
      "ksg-box--adhoc",
    );
    expect(document.querySelectorAll(".ksg-left-item")).toHaveLength(4);
  });

  it("colours bars by 作業, draws the assignee's line and marks state", async () => {
    const host = fakeHost({
      tasks: [
        task("late", "2026-12-01", "2026-12-10"),
        task("done", "2026-12-01", "2026-12-10", { status: "done" }),
        task("doing", "2026-12-14", "2027-01-20", {
          status: "in-progress",
          assigneeId: "u1",
          assigneeName: "Sato Ken",
        }),
      ],
      works: { doing: "準備", late: "gone" },
      workOptions: ["調査", "準備"],
    });
    await host.server.call("owner", "PUT", "/workspaces/ws1/colors/u1", {
      color: "#123456",
    });
    await openGantt("late");
    const group = (id: string) => shape("bar", id).closest("g");
    expect(group("late")?.getAttribute("class")).toBe("ksg-bar ksg-bar--late");
    expect(group("done")?.getAttribute("class")).toBe("ksg-bar ksg-bar--done");
    expect(group("doing")?.getAttribute("class")).toBe("ksg-bar ksg-bar--open");
    expect(shape("bar", "doing").getAttribute("fill")).toBe(WORK_PALETTE[1]);
    expect(shape("bar", "late").getAttribute("fill")).toBe(WORK_PALETTE[0]);
    expect(shape("bar", "done").getAttribute("fill")).toBe(NO_WORK);
    expect(
      group("doing")?.querySelector(".ksg-owner")?.getAttribute("fill"),
    ).toBe("#123456");
    expect(group("late")?.querySelector(".ksg-owner")).toBeNull();
    expect(shape("bar", "doing").textContent).toBe(
      "doing  12/14–1/20  26d  Sato Ken",
    );
    expect(group("doing")?.querySelector(".ksg-bar-days")?.textContent).toBe(
      "26d",
    );
    expect(document.querySelector(".ksg-legend")?.textContent).toContain(
      "調査",
    );
    expect(document.querySelector(".ksg-legend")?.textContent).toContain(
      "準備",
    );
  });

  it("hatches canceled tasks and heads a box with its owner and days", async () => {
    fakeHost({
      tasks: [
        task("p", "2026-12-14", "2026-12-18", { assigneeId: "u1" }),
        task("k", "2026-12-15", "2026-12-15", { status: "canceled" }),
        task("q", "2026-12-14", "2026-12-18"),
        task("x", "2026-12-15", "2026-12-15"),
      ],
      relations: [subtask("p", "k"), subtask("q", "x")],
      columns: [
        { id: "c1", name: "Open", slug: "open", isFinal: false },
        { id: "c2", name: "Done", slug: "done", isFinal: true },
        { id: "c3", name: "Canceled", slug: "canceled", isFinal: true },
      ],
    });
    await openGantt("p");
    expect(document.querySelectorAll(".ksg-hatch")).toHaveLength(1);
    const heads = [...document.querySelectorAll(".ksg-box-head")];
    expect(heads.map((h) => h.textContent)).toEqual(["p  5d", "q  5d"]);
    expect(heads[0]?.querySelector("circle")).not.toBeNull();
    expect(heads[1]?.querySelector("circle")).toBeNull();
  });

  it("folds a Sprint, per user", async () => {
    const host = fakeHost({
      tasks: [
        task("parent", "2026-12-14", "2026-12-31"),
        task("kid", "2026-12-15", "2026-12-18"),
      ],
      relations: [subtask("parent", "kid")],
    });
    await addSprint(host, "S", "2026-12-14", "2026-12-31", ["parent"]);
    const view = await openGantt("S");
    expect(
      screen.getByRole("button", { name: "parent", expanded: true }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "S", expanded: true }));
    expect(screen.queryAllByRole("button", { name: "parent" })).toEqual([]);
    expect(
      JSON.parse(
        window.localStorage.getItem(
          "kaneo-sprint-gantt:user-owner:ws1:collapsed",
        ) ?? "[]",
      ),
    ).toHaveLength(1);

    view.unmount();
    await openGantt("S");
    expect(screen.queryAllByRole("button", { name: "parent" })).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "S", expanded: false }));
    expect(
      screen.getByRole("button", { name: "parent", expanded: true }),
    ).toBeTruthy();
  });

  it("says so when the gantt cannot load", async () => {
    const host = fakeHost();
    host.fail(`GET ${P}/plan`);
    renderGantt();
    expect(await screen.findByText("Could not load the gantt.")).toBeTruthy();
  });
});

describe("scales and settings", () => {
  const pressed = () =>
    screen.getAllByRole("button", { pressed: true }).map((b) => b.textContent);

  it("keeps the scale per user and workspace", async () => {
    fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    const view = await openGantt("a");
    expect(pressed()).toEqual(["Week"]);
    fireEvent.click(screen.getByRole("button", { name: "Month" }));
    expect(
      window.localStorage.getItem("kaneo-sprint-gantt:user-owner:ws1:scale"),
    ).toBe('"month"');
    view.unmount();

    await openGantt("a");
    expect(pressed()).toEqual(["Month"]);
    fireEvent.click(screen.getByRole("button", { name: "Quarter" }));
    expect(pressed()).toEqual(["Quarter"]);
  });

  it("lets a person widen the name column, and keeps the width", async () => {
    fakeHost({ tasks: [task("a long task name", "2026-12-14", "2026-12-18")] });
    const view = await openGantt("a long task name");
    // The full name, dates and 工数 show on hover, however narrow the column.
    expect(
      screen.getAllByRole("button", { name: "a long task name" })[0]?.title,
    ).toBe("a long task name  12/14–12/18  5d");
    const column = () => document.querySelector<HTMLElement>(".ksg-left");
    const edge = screen.getByRole("separator", {
      name: "Resize the name column",
    });
    expect(column()?.style.flexBasis).toBe("360px");
    fireEvent.pointerDown(edge, { button: 0, clientX: 360, pointerId: 1 });
    fireEvent.pointerMove(edge, { clientX: 460, pointerId: 1 });
    fireEvent.pointerUp(edge, { pointerId: 1 });
    expect(column()?.style.flexBasis).toBe("460px");
    // Moving without a press, or pressing another button, does nothing.
    fireEvent.pointerMove(edge, { clientX: 900, pointerId: 1 });
    fireEvent.pointerDown(edge, { button: 2, clientX: 460, pointerId: 1 });
    fireEvent.pointerMove(edge, { clientX: 900, pointerId: 1 });
    expect(column()?.style.flexBasis).toBe("460px");
    fireEvent.pointerUp(edge, { pointerId: 1 });
    // Kept between visits; arrow keys step it, within its limits.
    view.unmount();
    await openGantt("a long task name");
    expect(column()?.style.flexBasis).toBe("460px");
    const again = screen.getByRole("separator");
    fireEvent.keyDown(again, { key: "ArrowLeft" });
    expect(column()?.style.flexBasis).toBe("440px");
    fireEvent.keyDown(again, { key: "Enter" });
    fireEvent.pointerDown(again, { button: 0, clientX: 0, pointerId: 1 });
    fireEvent.pointerMove(again, { clientX: -1000, pointerId: 1 });
    expect(column()?.style.flexBasis).toBe("240px");
    fireEvent.pointerMove(again, { clientX: 2000, pointerId: 1 });
    expect(column()?.style.flexBasis).toBe("720px");
  });

  it("starts from the defaults for another user", async () => {
    window.localStorage.setItem(
      "kaneo-sprint-gantt:user-owner:ws1:scale",
      '"month"',
    );
    fakeHost({
      role: "viewer",
      tasks: [task("a", "2026-12-14", "2026-12-18")],
    });
    await openGantt("a");
    expect(pressed()).toEqual(["Week"]);
  });

  it("keeps settings for a visitor who is not signed in under one key", async () => {
    fakeHost({
      signedOut: true,
      tasks: [task("a", "2026-12-14", "2026-12-18")],
    });
    await openGantt("a");
    fireEvent.click(screen.getByRole("button", { name: "Day" }));
    expect(
      window.localStorage.getItem("kaneo-sprint-gantt:anonymous:ws1:scale"),
    ).toBe('"day"');
  });

  it("hides weekends and holidays separately, in the day view only", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await host.server.call("owner", "PUT", "/workspaces/ws1/holidays/company", {
      holidays: [{ date: "2026-12-28", name: "年末休暇" }],
    });
    await openGantt("a");
    expect(screen.queryByRole("checkbox")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Day" }));
    const weekends = screen.getByRole("checkbox", { name: "Hide weekends" });
    const holidays = screen.getByRole("checkbox", { name: "Hide holidays" });
    expect((weekends as HTMLInputElement).checked).toBe(true);
    expect((holidays as HTMLInputElement).checked).toBe(true);
    expect(document.querySelectorAll(".ksg-gap").length).toBeGreaterThan(0);
    expect(document.querySelector(".ksg-weekend")).toBeNull();
    expect(document.querySelector(".ksg-holiday")).toBeNull();

    fireEvent.click(weekends);
    expect(document.querySelectorAll(".ksg-weekend").length).toBeGreaterThan(0);
    expect(document.querySelector(".ksg-holiday")).toBeNull();
    fireEvent.click(holidays);
    expect(document.querySelector(".ksg-gap")).toBeNull();
    expect(document.querySelectorAll(".ksg-holiday").length).toBeGreaterThan(1);
  });

  it("opens on today in the middle and scrolls a screen at a time", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(500);
    fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    const canvas = document.querySelector(".ksg-canvas") as HTMLElement;
    // Today, 12/15, is 141 days after 7/27, 10px a day.
    await waitFor(() => expect(canvas.scrollLeft).toBe(1410 - 250));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(canvas.scrollLeft).toBe(1160 + 400);
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(canvas.scrollLeft).toBe(1160 - 400);
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(canvas.scrollLeft).toBe(1160);

    // Today stays in the middle when the scale or the hidden days change.
    const offset = () =>
      Number(document.querySelector(".ksg-today")?.getAttribute("x1")) -
      canvas.scrollLeft;
    fireEvent.click(screen.getByRole("button", { name: "Day" }));
    await waitFor(() => expect(offset()).toBe(250 + 14));
    const hidden = canvas.scrollLeft;
    fireEvent.click(screen.getByRole("checkbox", { name: "Hide weekends" }));
    await waitFor(() => expect(canvas.scrollLeft).not.toBe(hidden));
    expect(offset()).toBe(250 + 14);
    vi.restoreAllMocks();
  });

  it("ignores paging until the gantt has loaded", async () => {
    fakeHost({ projectLoading: true });
    renderGantt();
    fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    expect(document.querySelector(".ksg-canvas")).toBeNull();
  });

  it("draws today's line on the gap when today is a hidden weekend", async () => {
    vi.setSystemTime(new Date("2026-12-19T03:00:00Z"));
    fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    fireEvent.click(screen.getByRole("button", { name: "Day" }));
    expect(document.querySelector(".ksg-top-tick")?.textContent).toContain(
      "2026/",
    );
    expect(document.querySelector(".ksg-tick--day")?.textContent).toContain(
      "Mo",
    );
    expect(document.querySelector(".ksg-tick--off")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Hide weekends" }));
    expect(document.querySelector(".ksg-tick--off")).not.toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Hide weekends" }));
    const line = document.querySelector(".ksg-today");
    const gap = [...document.querySelectorAll(".ksg-gap")].map((g) =>
      g.getAttribute("x1"),
    );
    expect(gap).toContain(line?.getAttribute("x1"));
  });
});

describe("who may change what", () => {
  for (const role of ["viewer", "member"] as const) {
    it(`lets a ${role} look, select and open cards, nothing more`, async () => {
      const host = fakeHost({
        role,
        tasks: [task("a", "2026-12-14", "2026-12-18")],
      });
      await addSprint(host, "S", "2026-12-14", "2026-12-31", ["a"]);
      await openGantt("a");
      for (const name of ["Save version", "Sprint", "Status colours"])
        expect(screen.queryByRole("button", { name })).toBeNull();
      // Says why nothing can be changed here.
      expect(
        screen.getByText("View only: admins change the plan here."),
      ).toBeTruthy();
      expect(screen.queryByRole("form", { name: "New task" })).toBeNull();
      expect(document.querySelector("[data-hit=handle]")).toBeNull();
      expect(
        screen.queryByRole("button", { name: "Archive selected" }),
      ).toBeNull();
      expect(document.querySelector(".ksg-grip")).toBeNull();
      expect(screen.getByText("S").tagName).toBe("SPAN");
      // Only the empty rows editors drop into are missing.
      expect(document.querySelectorAll(".ksg-left-item")).toHaveLength(1);

      select(shape("bar", "a"));
      expect(shape("bar", "a").closest("g")?.getAttribute("class")).toContain(
        "ksg-selected",
      );
      expect(document.querySelector("[data-hit=handle]")).toBeNull();
      expect(
        screen.queryByRole("button", { name: "Archive selected" }),
      ).toBeNull();
      fireEvent.doubleClick(shape("bar", "a"));
      expect(host.openTask).toHaveBeenCalledWith("a");
      fireEvent.click(screen.getByRole("button", { name: "a" }));
      expect(host.openTask).toHaveBeenCalledTimes(2);
    });
  }

  it("gives admins the editing controls", async () => {
    fakeHost({ role: "owner", tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    for (const name of ["Save version", "Sprint", "Status colours", "Colours"])
      expect(screen.getByRole("button", { name })).toBeTruthy();
    expect(
      screen.queryByText("View only: admins change the plan here."),
    ).toBeNull();
    expect(screen.getByRole("form", { name: "New task" })).toBeTruthy();
    expect(document.querySelector(".ksg-subbar")).not.toBeNull();
    expect(
      screen.queryByRole("button", { name: "Archive selected" }),
    ).toBeNull();
    expect(document.querySelector(".ksg-grip")).not.toBeNull();
    select(shape("bar", "a"));
    expect(document.querySelectorAll("[data-hit=handle]")).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: "Archive selected" }),
    ).toBeTruthy();
  });

  it("saves one daily snapshot when an editor opens the gantt", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    await waitFor(async () => {
      const versions = await host.server.call("member", "GET", `${P}/versions`);
      expect(versions.body.map((v: { id: string }) => v.id)).toEqual([
        "daily-2026-12-15",
      ]);
    });
  });

  it("keeps the tasks the filters hide in the daily snapshot", async () => {
    const host = fakeHost({
      tasks: [
        task("a", "2026-12-14", "2026-12-18"),
        task("h", "2026-12-16", "2026-12-17"),
      ],
      hidden: ["h"],
    });
    await openGantt("a");
    const daily = () =>
      host.server.call("member", "GET", `${P}/versions/daily-2026-12-15`);
    await waitFor(async () => expect((await daily()).status).toBe(200));
    expect((await daily()).body.tasks).toEqual({
      a: { title: "a", start: "2026-12-14", end: "2026-12-18" },
      h: { title: "h", start: "2026-12-16", end: "2026-12-17" },
    });
  });

  it("shows the gantt even when the daily snapshot cannot be saved", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    host.fail(`PUT ${P}/versions/daily`);
    await openGantt("a");
    await waitFor(() => expect(host.toast.error).not.toHaveBeenCalled());
    expect(screen.getAllByRole("button", { name: "a" })).toHaveLength(1);
  });
});
