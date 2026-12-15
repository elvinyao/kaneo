import type { Gantt } from "./gantt.js";
import { expect, test } from "./fixtures.js";

// DESIGN.md「甘特视图」: Sprints are added, changed and deleted in a dialog;
// tasks change Sprint when an admin drags them up or down.
async function dragTo(gantt: Gantt, id: string, y: number) {
  const bar = await gantt.bar(id).boundingBox();
  if (!bar) throw new Error("bar not drawn");
  await gantt.drag(gantt.bar(id), 0, "move", y - (bar.y + bar.height / 2));
}

test.describe("Sprints", () => {
  test("are added, changed and deleted in a dialog, keeping their tasks", async ({
    kaneo,
    project,
    open,
  }) => {
    const task = await kaneo.task(project, {
      title: "Work",
      start: "2026-12-15",
      end: "2026-12-18",
    });
    const gantt = await open("owner");
    const page = gantt.page;
    const dialog = page.getByRole("dialog", { name: "Sprint", exact: true });

    await gantt.button("Sprint").click();
    await dialog.getByLabel("Sprint name").fill("  Sprint 1  ");
    await dialog.getByLabel("Start").fill("2026-12-14");
    await dialog.getByLabel("End").fill("2026-12-31");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole("button", {
        name: "Sprint 1",
        exact: true,
        expanded: true,
      }),
    ).toBeVisible();
    const [sprint] = (await kaneo.plan(project)).sprints;
    expect(sprint).toMatchObject({
      name: "Sprint 1",
      start: "2026-12-14",
      end: "2026-12-31",
    });

    // An end before the start cannot be saved.
    await page.locator(".ksg-left-group .ksg-link").click();
    await dialog.getByLabel("End").fill("2026-12-01");
    await expect(
      dialog.getByRole("button", { name: "Save", exact: true }),
    ).toBeDisabled();
    await dialog.getByLabel("Sprint name").fill("Sprint A");
    await dialog.getByLabel("End").fill("2027-01-08");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(
      page.getByRole("button", {
        name: "Sprint A",
        exact: true,
        expanded: true,
      }),
    ).toBeVisible();
    expect((await kaneo.plan(project)).sprints[0]).toMatchObject({
      name: "Sprint A",
      end: "2027-01-08",
    });

    await kaneo.sprint(project, "Sprint B", "2027-01-11", "2027-01-22");
    await page.reload();
    // Into Sprint A's empty row, just under its name.
    const header = await page.locator(".ksg-left-group").first().boundingBox();
    if (!header) throw new Error("Sprint not drawn");
    await dragTo(gantt, task, header.y + header.height + 16);
    await expect
      .poll(async () => (await kaneo.plan(project)).membership[task])
      .toBe(sprint?.id);

    await page.locator(".ksg-left-group .ksg-link").first().click();
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();
    await dialog
      .getByRole("button", {
        name: "Delete Sprint, keep its tasks",
        exact: true,
      })
      .click();
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole("button", { name: "Sprint A", exact: true }),
    ).toHaveCount(0);
    await expect(gantt.bar(task)).toBeVisible();
    const after = await kaneo.plan(project);
    expect(after.sprints.map((s) => s.name)).toEqual(["Sprint B"]);
    expect(after.membership[task]).toBeUndefined();
  });

  test("stack in date order, and Escape closes the dialog unsaved", async ({
    kaneo,
    project,
    open,
  }) => {
    await kaneo.sprint(project, "Later", "2027-01-11", "2027-01-22");
    await kaneo.sprint(project, "Sooner", "2026-12-14", "2026-12-25");
    const gantt = await open("owner");
    const names = gantt.page.locator(".ksg-left-group .ksg-link");
    await expect(names).toHaveText(["Sooner", "Later"]);

    await gantt.button("Sprint").click();
    const dialog = gantt.page.getByRole("dialog", {
      name: "Sprint",
      exact: true,
    });
    await dialog.getByLabel("Sprint name").fill("Never");
    await gantt.page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    expect((await kaneo.plan(project)).sprints).toHaveLength(2);
  });

  test("a task leaves its Sprint when dragged below the divider", async ({
    kaneo,
    project,
    open,
  }) => {
    const a = await kaneo.task(project, {
      title: "Alpha",
      start: "2026-12-14",
      end: "2026-12-16",
    });
    await kaneo.task(project, {
      title: "Gamma",
      start: "2026-12-14",
      end: "2026-12-18",
    });
    await kaneo.sprint(project, "Sprint 1", "2026-12-14", "2027-01-08", [a]);
    const gantt = await open("owner");
    // The empty row under Gamma, below the divider.
    const gamma = await gantt.page
      .locator(".ksg-left-item", { hasText: "Gamma" })
      .boundingBox();
    if (!gamma) throw new Error("row not drawn");
    await dragTo(gantt, a, gamma.y + gamma.height + 16);
    await expect
      .poll(async () => (await kaneo.plan(project)).membership[a])
      .toBeUndefined();
    expect(await kaneo.dates(a)).toEqual({
      start: "2026-12-14",
      end: "2026-12-16",
    });
  });

  test("are for admins only", async ({ kaneo, project, open }) => {
    await kaneo.sprint(project, "Sprint 1", "2026-12-14", "2027-01-08");
    const gantt = await open("member");
    await expect(gantt.button("Sprint")).toHaveCount(0);
    await expect(gantt.page.locator(".ksg-left-group .ksg-link")).toHaveCount(
      0,
    );
  });
});
