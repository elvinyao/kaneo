// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  addSprint,
  openGantt,
  renderGantt,
  shape,
  setupGanttTests,
} from "./test-gantt.js";
import { fakeHost, PROJECT, subtask, task } from "./test-host.js";

setupGanttTests();

const P = `/projects/${PROJECT}`;

const rows = () =>
  [...document.querySelectorAll(".ksg-left > div")].map(
    (el) => el.className.split(" ")[0]?.replace("ksg-left-", "") ?? "",
  );

describe("gantt rows", () => {
  it("stacks Sprints by date with their rows, and the rest below a divider", async () => {
    const host = fakeHost({
      tasks: [
        task("theme", "2026-12-14", "2027-01-08"),
        task("adhoc", "2026-12-15", "2026-12-16"),
        task("loose", "2026-12-16", "2026-12-18"),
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
    expect(rows()).toEqual([
      "header",
      "group",
      "item",
      "group",
      "item",
      "divider",
      "item",
    ]);
    expect(shape("box", "theme").getAttribute("class")).toContain(
      "ksg-box--theme",
    );
    expect(shape("box", "adhoc").getAttribute("class")).toContain(
      "ksg-box--adhoc",
    );
    expect(shape("box", "loose").getAttribute("class")).toContain(
      "ksg-box--other",
    );
  });

  it("colours bars by status, marks late ones, and shows the assignee", async () => {
    fakeHost({
      tasks: [
        task("late", "2026-12-01", "2026-12-10"),
        task("done", "2026-12-01", "2026-12-10", { status: "done" }),
        task("doing", "2026-12-14", "2027-01-20", {
          status: "in-progress",
          assigneeName: "Sato Ken",
        }),
      ],
    });
    await openGantt("late");
    const barClass = (id: string) =>
      shape("bar", id).closest("g")?.getAttribute("class");
    expect(barClass("late")).toBe("ksg-bar ksg-bar--late");
    expect(barClass("done")).toBe("ksg-bar ksg-bar--done");
    expect(barClass("doing")).toBe("ksg-bar ksg-bar--doing");
    expect(shape("bar", "doing").closest("g")?.textContent).toContain("SK");
    expect(shape("bar", "doing").textContent).toBe(
      "doing  12/14–1/20  Sato Ken",
    );
  });

  it("folds a Sprint and opens a row's sub-tasks, per user", async () => {
    const host = fakeHost({
      tasks: [
        task("parent", "2026-12-14", "2026-12-31"),
        task("kid", "2026-12-15", "2026-12-18"),
      ],
      relations: [subtask("parent", "kid")],
    });
    await addSprint(host, "S", "2026-12-14", "2026-12-31", ["parent"]);
    const view = await openGantt("S");

    fireEvent.click(
      screen.getByRole("button", { name: "parent", expanded: false }),
    );
    expect(screen.getByRole("button", { name: "kid" })).toBeTruthy();
    expect(rows()).toContain("kid");
    fireEvent.click(screen.getByRole("button", { name: "kid" }));
    expect(host.openTask).toHaveBeenCalledWith("kid");
    fireEvent.click(screen.getByRole("button", { name: "S", expanded: true }));
    expect(screen.queryAllByRole("button", { name: "parent" })).toEqual([]);
    expect(
      JSON.parse(
        window.localStorage.getItem(
          "kaneo-sprint-gantt:user-member:ws1:collapsed",
        ) ?? "[]",
      ),
    ).toHaveLength(1);

    view.unmount();
    await openGantt("S");
    expect(screen.queryAllByRole("button", { name: "parent" })).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "S", expanded: false }));
    expect(screen.getByRole("button", { name: "kid" })).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "parent", expanded: true }),
    );
    expect(screen.queryByRole("button", { name: "kid" })).toBeNull();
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
      window.localStorage.getItem("kaneo-sprint-gantt:user-member:ws1:scale"),
    ).toBe('"month"');
    view.unmount();

    await openGantt("a");
    expect(pressed()).toEqual(["Month"]);
    fireEvent.click(screen.getByRole("button", { name: "Quarter" }));
    expect(pressed()).toEqual(["Quarter"]);
  });

  it("starts from the defaults for another user", async () => {
    window.localStorage.setItem(
      "kaneo-sprint-gantt:user-member:ws1:scale",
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

  it("hides or shades weekends and holidays in the day view only", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await host.server.call("owner", "PUT", "/workspaces/ws1/holidays/company", {
      holidays: [{ date: "2026-12-28", name: "年末休暇" }],
    });
    await openGantt("a");
    expect(screen.queryByRole("checkbox")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Day" }));
    const hide = screen.getByRole("checkbox", {
      name: "Hide weekends and holidays",
    });
    expect((hide as HTMLInputElement).checked).toBe(true);
    expect(document.querySelectorAll(".ksg-gap").length).toBeGreaterThan(0);
    expect(document.querySelector(".ksg-weekend")).toBeNull();

    fireEvent.click(hide);
    expect(document.querySelector(".ksg-gap")).toBeNull();
    expect(document.querySelectorAll(".ksg-weekend").length).toBeGreaterThan(0);
    // 12/28 from the company list and 1/1 from the built-in list.
    expect(document.querySelectorAll(".ksg-holiday")).toHaveLength(3);
  });

  it("pages through time and comes back to today", async () => {
    fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    const todayLine = () => document.querySelector(".ksg-today");
    expect(todayLine()).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    console.log(
      "DBG",
      document.querySelector(".ksg-today")?.outerHTML,
      document.querySelector(".ksg-tick")?.textContent,
    );
    expect(todayLine()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(todayLine()).not.toBeNull();
    // Pages overlap, so today is still in sight one page back.
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(todayLine()).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(todayLine()).toBeNull();
    // Changing the scale also comes back to today.
    fireEvent.click(screen.getByRole("button", { name: "Day" }));
    expect(todayLine()).not.toBeNull();
  });
});

describe("who may change what", () => {
  it("lets viewers look and open cards, nothing more", async () => {
    const host = fakeHost({
      role: "viewer",
      tasks: [task("a", "2026-12-14", "2026-12-18")],
    });
    await addSprint(host, "S", "2026-12-14", "2026-12-31", ["a"]);
    await openGantt("a");
    expect(screen.queryByRole("button", { name: /Sprint/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Move a" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Status colours" })).toBeNull();
    expect(document.querySelector("[data-hit=blank]")).toBeNull();
    expect(document.querySelector("[data-hit=handle]")).toBeNull();
    expect(screen.getByText("S").tagName).toBe("SPAN");

    const bar = shape("bar", "a");
    fireEvent.pointerDown(bar, { clientX: 1, button: 0 });
    fireEvent.pointerUp(bar.closest("svg") as Element);
    expect(host.openTask).toHaveBeenCalledWith("a");
    fireEvent.click(screen.getByRole("button", { name: "a" }));
    expect(host.openTask).toHaveBeenCalledTimes(2);
    const versions = await host.server.call("viewer", "GET", `${P}/versions`);
    expect(versions.body).toEqual([]);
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
});

describe("small things that must not get in the way", () => {
  it("shows the gantt even when the daily snapshot cannot be saved", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    host.fail(`PUT ${P}/versions/daily`);
    await openGantt("a");
    await waitFor(() => expect(host.toast.error).not.toHaveBeenCalled());
    expect(screen.getAllByRole("button", { name: "a" })).toHaveLength(1);
  });

  it("draws today's line on the gap when today is a hidden weekend", async () => {
    vi.setSystemTime(new Date("2026-12-19T03:00:00Z"));
    fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    fireEvent.click(screen.getByRole("button", { name: "Day" }));
    const line = document.querySelector(".ksg-today");
    const gap = [...document.querySelectorAll(".ksg-gap")].map((g) =>
      g.getAttribute("x1"),
    );
    expect(gap).toContain(line?.getAttribute("x1"));
  });
});
