// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { openGantt, select, setupGanttTests, shape } from "./test-gantt.js";
import { fakeHost, subtask, task } from "./test-host.js";

setupGanttTests();

describe("deleting the selected task", () => {
  it("asks twice, deletes a leaf task, and keeps sub-tasks when deleting a parent", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [
        task("parent", "2026-12-14", "2026-12-25"),
        task("kid", "2026-12-15", "2026-12-16"),
        task("solo", "2026-12-17", "2026-12-18"),
      ],
      relations: [subtask("parent", "kid")],
    });
    await openGantt("parent");
    expect(
      screen.queryByRole("button", { name: "Delete selected" }),
    ).toBeNull();

    // Selecting another task resets the pending confirmation.
    select(shape("bar", "solo"));
    fireEvent.click(screen.getByRole("button", { name: "Delete selected" }));
    expect(screen.getByRole("button", { name: "Confirm delete" })).toBeTruthy();
    select(shape("box", "parent"));
    fireEvent.click(screen.getByRole("button", { name: "Delete selected" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Delete, keep sub-tasks" }),
    );
    await waitFor(() =>
      expect(host.tasks().map((t) => t.id)).toEqual(["kid", "solo"]),
    );
    expect(host.relations).toEqual([]);
    expect(screen.queryByRole("button", { name: /Delete/ })).toBeNull();

    // Delete a leaf task cleanly.
    select(shape("bar", "solo"));
    fireEvent.click(screen.getByRole("button", { name: "Delete selected" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
    await waitFor(() => expect(host.tasks().map((t) => t.id)).toEqual(["kid"]));
  });

  it("shows an error and keeps the task when deletion fails", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [task("solo", "2026-12-17", "2026-12-18")],
    });
    host.fail("DELETE /task/solo");
    await openGantt("solo");
    select(shape("bar", "solo"));
    fireEvent.click(screen.getByRole("button", { name: "Delete selected" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Could not save the change. Try again.",
      ),
    );
    expect(host.tasks().map((t) => t.id)).toEqual(["solo"]);
  });
});
