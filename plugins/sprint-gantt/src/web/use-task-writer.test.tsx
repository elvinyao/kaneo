// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { addSprint, openGantt, setupGanttTests, shape } from "./test-gantt.js";
import { fakeHost, iso, PROJECT, task } from "./test-host.js";

setupGanttTests();

const P = `/projects/${PROJECT}`;
// Two tasks that stick out of their Sprint, one that fits.
async function spilling(role: "owner" | "member" = "owner") {
  const host = fakeHost({
    role,
    tasks: [
      task("a", "2026-12-28", "2027-01-05"),
      task("b", "2026-12-14", "2026-12-16"),
      task("c", "2026-12-10", "2026-12-15"),
    ],
  });
  await addSprint(host, "S", "2026-12-14", "2026-12-31", ["a", "b", "c"]);
  await openGantt("a");
  return host;
}
const pullBack = () => screen.queryByRole("button", { name: /Pull back/ });
// Today's pull-back entry; setting up the Sprint logged plan entries too.
const pulled = async (host: ReturnType<typeof fakeHost>) =>
  (
    await host.server.call("viewer", "GET", `${P}/history/2026-12-15`)
  ).body.find((e: { reason: string }) => e.reason === "pullBack");

describe("pulling tasks back into their Sprint", () => {
  it("marks what sticks out and moves it back inside", async () => {
    const host = await spilling();
    expect(pullBack()?.textContent).toBe("Pull back 2");
    expect(shape("bar", "a").closest("g")?.getAttribute("class")).toContain(
      "ksg-flagged",
    );
    expect(
      document.querySelector(".ksg-frame")?.getAttribute("class"),
    ).toContain("ksg-flagged");
    expect(shape("bar", "b").closest("g")?.getAttribute("class")).not.toContain(
      "ksg-flagged",
    );

    fireEvent.click(pullBack() as HTMLElement);
    await waitFor(() => expect(pullBack()).toBeNull());
    expect(host.updateTask).toHaveBeenCalledWith("a", {
      startDate: iso("2026-12-23"),
      dueDate: iso("2026-12-31"),
    });
    expect(host.updateTask).toHaveBeenCalledWith("c", {
      startDate: iso("2026-12-14"),
      dueDate: iso("2026-12-19"),
    });
    expect(host.updateTask).toHaveBeenCalledTimes(2);
    await waitFor(async () => expect(await pulled(host)).toBeTruthy());
  });

  it("says when some dates could not be saved and logs only the rest", async () => {
    const host = await spilling();
    host.fail("update:a");
    fireEvent.click(pullBack() as HTMLElement);
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Could not save the change. Try again.",
      ),
    );
    await waitFor(async () => {
      const entry = await pulled(host);
      expect(entry?.tasks.map((t: { id: string }) => t.id)).toEqual(["c"]);
    });
  });

  it("says when the dates were saved but not logged", async () => {
    const host = await spilling();
    host.fail(`POST ${P}/history`);
    fireEvent.click(pullBack() as HTMLElement);
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Saved, but the change was not added to history.",
      ),
    );
    expect(host.updateTask).toHaveBeenCalledTimes(2);
  });

  it("logs nothing when no dates could be saved", async () => {
    const host = await spilling();
    host.fail("update:a");
    host.fail("update:c");
    fireEvent.click(pullBack() as HTMLElement);
    await waitFor(() => expect(host.toast.error).toHaveBeenCalled());
    expect(await pulled(host)).toBeUndefined();
  });

  it("is not offered to people who are not admins", async () => {
    await spilling("member");
    expect(pullBack()).toBeNull();
  });
});
