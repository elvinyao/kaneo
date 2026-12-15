// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { openGantt, setupGanttTests, shape } from "./test-gantt.js";
import { fakeHost, PROJECT, task } from "./test-host.js";

setupGanttTests();

const P = `/projects/${PROJECT}`;
const tasks = [
  task("a", "2026-12-14", "2026-12-18", { status: "in-progress" }),
];
const open = () => {
  fireEvent.click(screen.getByRole("button", { name: "Status colours" }));
  return screen.getByRole("dialog", { name: "Status colours" });
};
const selects = (dialog: HTMLElement) =>
  within(dialog)
    .getAllByRole("combobox")
    .map((s) => (s as HTMLSelectElement).value);

describe("status colours", () => {
  it("are for admins only", async () => {
    fakeHost({ role: "member", tasks });
    await openGantt("a");
    expect(screen.queryByRole("button", { name: "Status colours" })).toBeNull();
  });

  it("start from a guess per column and save the admin's choice", async () => {
    const host = fakeHost({ role: "owner", tasks });
    await openGantt("a");
    const barClass = () =>
      shape("bar", "a").closest("g")?.getAttribute("class");
    expect(barClass()).toBe("ksg-bar ksg-bar--open");

    const dialog = open();
    expect(selects(dialog)).toEqual(["todo", "doing", "done"]);
    const inProgress = within(dialog).getByRole("combobox", {
      name: "In progress",
    });
    fireEvent.change(inProgress, { target: { value: "done" } });
    expect(selects(dialog)).toEqual(["todo", "done", "done"]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const plan = (await host.server.call("viewer", "GET", `${P}/plan`)).body;
    expect(plan.statusGroups).toEqual({
      "to-do": "todo",
      "in-progress": "done",
      done: "done",
    });
    expect(barClass()).toBe("ksg-bar ksg-bar--done");

    // Opened again, it shows what was saved.
    expect(selects(open())).toEqual(["todo", "done", "done"]);
  });

  it("stay open when the choice cannot be saved, and cancel", async () => {
    const host = fakeHost({ role: "owner", tasks });
    host.fail(`PUT ${P}/status-groups`);
    await openGantt("a");
    const dialog = open();
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(host.toast.error).toHaveBeenCalled());
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
