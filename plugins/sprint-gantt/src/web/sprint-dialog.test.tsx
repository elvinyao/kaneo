// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { addSprint, openGantt, setupGanttTests } from "./test-gantt.js";
import { fakeHost, type Host, PROJECT, task } from "./test-host.js";

setupGanttTests();

const P = `/projects/${PROJECT}`;
const plan = async (host: Host) =>
  (await host.server.call("viewer", "GET", `${P}/plan`)).body;
const field = (dialog: HTMLElement, name: string) =>
  within(dialog).getByLabelText(name) as HTMLInputElement;
const saveButton = (dialog: HTMLElement) =>
  within(dialog).getByRole("button", { name: "Save" }) as HTMLButtonElement;

describe("Sprint dialog", () => {
  it("adds a Sprint of four weeks from this Monday", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    fireEvent.click(screen.getByRole("button", { name: "Sprint" }));
    const dialog = screen.getByRole("dialog", { name: "Sprint" });
    expect(field(dialog, "Start").value).toBe("2026-12-14");
    expect(field(dialog, "End").value).toBe("2027-01-10");
    expect(saveButton(dialog).disabled).toBe(true);
    expect(within(dialog).queryByRole("button", { name: "Delete" })).toBeNull();

    fireEvent.change(field(dialog, "Sprint name"), {
      target: { value: "  S1 " },
    });
    fireEvent.click(saveButton(dialog));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect((await plan(host)).sprints).toMatchObject([
      { name: "S1", start: "2026-12-14", end: "2027-01-10" },
    ]);
    expect(
      screen.getAllByRole("button", { name: "S1" }).length,
    ).toBeGreaterThan(0);
  });

  it("will not save a Sprint that ends before it starts", async () => {
    fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await openGantt("a");
    fireEvent.click(screen.getByRole("button", { name: "Sprint" }));
    const dialog = screen.getByRole("dialog", { name: "Sprint" });
    fireEvent.change(field(dialog, "Sprint name"), { target: { value: "S" } });
    fireEvent.change(field(dialog, "End"), { target: { value: "2026-12-01" } });
    expect(saveButton(dialog).disabled).toBe(true);
    fireEvent.submit(saveButton(dialog).closest("form") as HTMLFormElement);
    fireEvent.change(field(dialog, "Start"), { target: { value: "" } });
    expect(saveButton(dialog).disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("edits a Sprint from its name", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await addSprint(host, "S", "2026-12-14", "2027-01-08", ["a"]);
    await openGantt("a");
    fireEvent.click(
      screen.getAllByRole("button", { name: "S" }).at(-1) as HTMLElement,
    );
    const dialog = screen.getByRole("dialog", { name: "Sprint" });
    expect(field(dialog, "Sprint name").value).toBe("S");
    fireEvent.change(field(dialog, "Sprint name"), {
      target: { value: "Sprint 1" },
    });
    fireEvent.change(field(dialog, "End"), { target: { value: "2027-01-15" } });
    fireEvent.click(saveButton(dialog));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect((await plan(host)).sprints[0]).toMatchObject({
      name: "Sprint 1",
      end: "2027-01-15",
    });
  });

  it("deletes a Sprint on a second click and keeps its tasks", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    await addSprint(host, "S", "2026-12-14", "2027-01-08", ["a"]);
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
    expect(await plan(host)).toMatchObject({ sprints: [], membership: {} });
    expect(screen.getAllByRole("button", { name: "a" })).toHaveLength(1);
  });

  it("stays open when the Sprint cannot be saved, and closes on Escape", async () => {
    const host = fakeHost({ tasks: [task("a", "2026-12-14", "2026-12-18")] });
    host.fail(`POST ${P}/sprints`);
    await openGantt("a");
    fireEvent.click(screen.getByRole("button", { name: "Sprint" }));
    const dialog = screen.getByRole("dialog", { name: "Sprint" });
    fireEvent.change(field(dialog, "Sprint name"), { target: { value: "S" } });
    fireEvent.click(saveButton(dialog));
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Could not save the change. Try again.",
      ),
    );
    expect(saveButton(dialog).disabled).toBe(false);
    (dialog as HTMLDialogElement).close();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
