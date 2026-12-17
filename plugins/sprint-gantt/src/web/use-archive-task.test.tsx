// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import {
  addSprint,
  openGantt,
  select,
  setupGanttTests,
  shape,
} from "./test-gantt.js";
import { fakeHost, PROJECT, subtask, task } from "./test-host.js";

setupGanttTests();

const statusOf = (host: ReturnType<typeof fakeHost>, id: string) =>
  host.tasks().find((t) => t.id === id)?.status;
const log = async (host: ReturnType<typeof fakeHost>) => {
  const days = await host.server.call(
    "owner",
    "GET",
    `/projects/${PROJECT}/history`,
  );
  const day = (days.body as string[]).at(-1);
  const r = await host.server.call(
    "owner",
    "GET",
    `/projects/${PROJECT}/history/${day}`,
  );
  return r.body as { reason: string; archived?: { id: string }[] }[];
};

describe("archiving the selected task", () => {
  it("asks twice by name, archives instead of deleting, and offers it back", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [
        task("parent", "2026-12-14", "2026-12-25", { status: "in-progress" }),
        task("kid", "2026-12-15", "2026-12-16"),
        task("solo", "2026-12-17", "2026-12-18"),
      ],
      relations: [subtask("parent", "kid")],
    });
    const sprint = await addSprint(host, "S", "2026-12-14", "2027-01-08", [
      "parent",
      "solo",
    ]);
    await openGantt("parent");
    expect(
      screen.queryByRole("button", { name: "Archive selected" }),
    ).toBeNull();

    // Selecting another task resets the pending confirmation, and so does
    // coming back to the first one.
    select(shape("bar", "solo"));
    fireEvent.click(screen.getByRole("button", { name: "Archive selected" }));
    expect(screen.getByRole("button", { name: "Archive “solo”" })).toBeTruthy();
    select(shape("box", "parent"));
    select(shape("bar", "solo"));
    expect(screen.queryByRole("button", { name: "Archive “solo”" })).toBeNull();
    select(shape("box", "parent"));
    fireEvent.click(screen.getByRole("button", { name: "Archive selected" }));
    fireEvent.click(
      screen.getByRole("button", {
        name: "Archive “parent”; its 1 sub-tasks stay in its place",
      }),
    );
    // Archived in Kaneo, not deleted: its link stays, so the sub-task shows
    // on its own row, right under where the parent was, in its Sprint.
    await waitFor(() => expect(statusOf(host, "parent")).toBe("archived"));
    const plan = (
      await host.server.call("viewer", "GET", `/projects/${PROJECT}/plan`)
    ).body;
    expect(plan.membership).toMatchObject({ kid: sprint });
    expect(plan.rows).toMatchObject({ parent: 0, kid: 1, solo: 2 });
    expect(host.relations).toHaveLength(1);
    await screen.findByText("Archived “parent”");
    expect(document.querySelector('[data-hit="box"]')).toBeNull();
    await waitFor(async () =>
      expect(
        (await log(host)).filter((e) => e.reason.endsWith("archive")),
      ).toEqual([
        expect.objectContaining({
          reason: "archive",
          archived: [expect.objectContaining({ id: "parent" })],
        }),
      ]),
    );

    // Undo puts it back in the column it was in.
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(statusOf(host, "parent")).toBe("in-progress"));
    await waitFor(() => expect(shape("box", "parent")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    // Same clock time in the tests, so the two entries may come either way.
    await waitFor(async () =>
      expect(
        (await log(host))
          .map((e) => e.reason)
          .filter((r) => r.endsWith("archive"))
          .sort(),
      ).toEqual(["archive", "unarchive"]),
    );
  });

  it("keeps the Sprint and row of a task the filters hide when a parent is archived", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [
        task("parent", "2026-12-14", "2026-12-25"),
        task("kid", "2026-12-15", "2026-12-16"),
        task("h", "2026-12-16", "2026-12-17"),
        task("solo", "2026-12-17", "2026-12-18"),
      ],
      relations: [subtask("parent", "kid")],
      hidden: ["h"],
    });
    const P = `/projects/${PROJECT}`;
    const sprint = await addSprint(host, "S", "2026-12-14", "2027-01-08", [
      "parent",
      "h",
      "solo",
    ]);
    await host.server.call("owner", "PUT", `${P}/arrangement`, {
      rev: (await host.server.call("viewer", "GET", `${P}/plan`)).body.rev,
      membership: { parent: sprint, h: sprint, solo: sprint },
      rows: { parent: 0, h: 1, solo: 2 },
      lanes: {},
    });
    await openGantt("parent");
    select(shape("box", "parent"));
    fireEvent.click(screen.getByRole("button", { name: "Archive selected" }));
    fireEvent.click(
      screen.getByRole("button", {
        name: "Archive “parent”; its 1 sub-tasks stay in its place",
      }),
    );
    await waitFor(() => expect(statusOf(host, "parent")).toBe("archived"));
    const plan = (await host.server.call("viewer", "GET", `${P}/plan`)).body;
    // kid takes the row right under its parent; h stays under them.
    expect(plan.rows).toEqual({ parent: 0, kid: 1, h: 2, solo: 3 });
    expect(plan.membership).toEqual({
      parent: sprint,
      kid: sprint,
      h: sprint,
      solo: sprint,
    });
  });

  it("archives a sub-task too, and hides the undo while a task is selected", async () => {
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
    select(shape("bar", "kid"));
    fireEvent.click(screen.getByRole("button", { name: "Archive selected" }));
    fireEvent.click(screen.getByRole("button", { name: "Archive “kid”" }));
    await waitFor(() => expect(statusOf(host, "kid")).toBe("archived"));
    await screen.findByText("Archived “kid”");
    select(shape("bar", "solo"));
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("keeps the parent when its sub-tasks cannot be put in its place", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [
        task("parent", "2026-12-14", "2026-12-25"),
        task("kid", "2026-12-15", "2026-12-16"),
      ],
      relations: [subtask("parent", "kid")],
    });
    host.fail(`PUT /projects/${PROJECT}/arrangement`);
    await openGantt("parent");
    select(shape("box", "parent"));
    fireEvent.click(screen.getByRole("button", { name: "Archive selected" }));
    fireEvent.click(
      screen.getByRole("button", {
        name: "Archive “parent”; its 1 sub-tasks stay in its place",
      }),
    );
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Could not save the change. Try again.",
      ),
    );
    expect(statusOf(host, "parent")).toBe("to-do");
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("shows an error and keeps the task when Kaneo refuses either way", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [task("solo", "2026-12-17", "2026-12-18")],
    });
    host.fail("PUT /task/status/solo");
    await openGantt("solo");
    select(shape("bar", "solo"));
    fireEvent.click(screen.getByRole("button", { name: "Archive selected" }));
    fireEvent.click(screen.getByRole("button", { name: "Archive “solo”" }));
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Could not save the change. Try again.",
      ),
    );
    expect(statusOf(host, "solo")).toBe("to-do");

    // The confirmation is asked again after a failure.
    host.heal("PUT /task/status/solo");
    fireEvent.click(screen.getByRole("button", { name: "Archive selected" }));
    fireEvent.click(screen.getByRole("button", { name: "Archive “solo”" }));
    const undo = await screen.findByRole("button", { name: "Undo" });
    host.fail("PUT /task/status/solo");
    fireEvent.click(undo);
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Could not put the task back.",
      ),
    );
    expect(statusOf(host, "solo")).toBe("archived");
    expect(
      within(document.body).getByRole("button", { name: "Undo" }),
    ).toBeTruthy();
  });

  it("warns when the archive is not written to history", async () => {
    const host = fakeHost({
      role: "owner",
      tasks: [task("solo", "2026-12-17", "2026-12-18")],
    });
    host.fail(`POST /projects/${PROJECT}/history`);
    await openGantt("solo");
    select(shape("bar", "solo"));
    fireEvent.click(screen.getByRole("button", { name: "Archive selected" }));
    fireEvent.click(screen.getByRole("button", { name: "Archive “solo”" }));
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Saved, but the change was not added to history.",
      ),
    );
    expect(statusOf(host, "solo")).toBe("archived");
  });
});
