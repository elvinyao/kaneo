// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { openGantt, setupGanttTests, shape } from "./test-gantt.js";
import { fakeHost, type Host, PROJECT, task } from "./test-host.js";

setupGanttTests();

const members = [
  { id: "user-owner", name: "Owner" },
  { id: "user-member", name: "Member" },
];
const tasks = [
  task("a", "2026-12-14", "2026-12-18", { assigneeId: "user-member" }),
];
const open = () => {
  fireEvent.click(screen.getByRole("button", { name: "Colours" }));
  return screen.getByRole("dialog", { name: "Colours" });
};
const swatch = (dialog: HTMLElement, name: string) =>
  within(dialog).getByLabelText(name) as HTMLInputElement;
const paint = (dialog: HTMLElement, name: string, color: string) =>
  fireEvent.change(swatch(dialog, name), { target: { value: color } });
const save = (dialog: HTMLElement) =>
  fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
const colors = async (host: Host) =>
  (await host.server.call("viewer", "GET", "/workspaces/ws1/colors")).body;

describe("colours", () => {
  it("let admins set the 作業 colours and anyone's colour", async () => {
    const host = fakeHost({
      tasks,
      members,
      works: { a: "調査" },
      workOptions: ["調査", "コード"],
    });
    await openGantt("a");
    const dialog = open();
    paint(dialog, "調査", "#112233");
    paint(dialog, "Member", "#445566");
    save(dialog);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await colors(host)).toEqual({ "user-member": "#445566" });
    const plan = (
      await host.server.call("viewer", "GET", `/projects/${PROJECT}/plan`)
    ).body;
    expect(plan.workColors).toMatchObject({ 調査: "#112233" });
    await waitFor(() =>
      expect(shape("bar", "a").getAttribute("fill")).toBe("#112233"),
    );
    expect(
      shape("bar", "a").closest("g")?.querySelector(".ksg-owner"),
    ).toHaveProperty("attributes.fill.value", "#445566");
  });

  it("let others set only their own colour", async () => {
    const host = fakeHost({
      role: "member",
      tasks,
      members,
      workOptions: ["調査"],
    });
    await openGantt("a");
    const dialog = open();
    expect(swatch(dialog, "調査").disabled).toBe(true);
    expect(swatch(dialog, "Owner").disabled).toBe(true);
    paint(dialog, "Member", "#abcdef");
    save(dialog);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await colors(host)).toEqual({ "user-member": "#abcdef" });
  });

  it("let a visitor who is not signed in only look, and close unchanged", async () => {
    const host = fakeHost({ role: "viewer", signedOut: true, tasks, members });
    await openGantt("a");
    const dialog = open();
    expect(within(dialog).queryByText("作業")).toBeNull();
    expect(swatch(dialog, "Member").disabled).toBe(true);
    save(dialog);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await colors(host)).toEqual({});
    open();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stay open when a colour cannot be saved", async () => {
    const host = fakeHost({ tasks, members });
    host.fail("PUT /workspaces/ws1/colors/user-member");
    await openGantt("a");
    const dialog = open();
    paint(dialog, "Member", "#445566");
    save(dialog);
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Could not save the change. Try again.",
      ),
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});
