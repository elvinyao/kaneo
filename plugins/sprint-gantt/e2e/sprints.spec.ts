import type { Locator } from "@playwright/test";
import type { Gantt } from "./gantt.js";
import { expect, test } from "./fixtures.js";

// DESIGN.md「甘特视图」: Sprints are added, changed and deleted in a dialog,
// and rows change Sprint or order by their grip in the left column.
async function dragRow(
  gantt: Gantt,
  title: string,
  to: Locator,
  where: "top" | "below",
) {
  const grip = await gantt.page
    .getByRole("button", { name: `Move ${title}` })
    .boundingBox();
  const target = await to.boundingBox();
  if (!grip || !target) throw new Error("row not drawn");
  const x = grip.x + grip.width / 2;
  const { mouse } = gantt.page;
  await mouse.move(x, grip.y + grip.height / 2);
  await mouse.down();
  await mouse.move(x, target.y + (where === "top" ? 3 : target.height + 6), {
    steps: 10,
  });
  await expect(gantt.page.locator(".ksg-drop-line")).toBeVisible();
  await mouse.up();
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
    const gantt = await open("member");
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
    await dragRow(
      gantt,
      "Work",
      page.locator(".ksg-left-group").first(),
      "below",
    );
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
    await expect(gantt.box(task)).toBeVisible();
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
    const gantt = await open("member");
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

  test("rows move between Sprints and reorder by their grip", async ({
    kaneo,
    project,
    open,
  }) => {
    const a = await kaneo.task(project, {
      title: "Alpha",
      start: "2026-12-14",
      end: "2026-12-16",
    });
    const b = await kaneo.task(project, {
      title: "Beta",
      start: "2026-12-15",
      end: "2026-12-17",
    });
    const loose = await kaneo.task(project, {
      title: "Gamma",
      start: "2026-12-16",
      end: "2026-12-18",
    });
    const sprint = await kaneo.sprint(
      project,
      "Sprint 1",
      "2026-12-14",
      "2027-01-08",
      [a, b],
    );
    const gantt = await open("member");
    const page = gantt.page;
    const row = (title: string) =>
      page.locator(".ksg-left-item", { hasText: title });
    const divider = page.locator(".ksg-left-divider");
    // The plan is saved before the page redraws it. Wait for the redraw
    // before the next drag, which aims at where rows are drawn.
    const drawnAbove = (upper: Locator, lower: Locator) =>
      expect
        .poll(async () => {
          const [u, l] = await Promise.all([
            upper.boundingBox(),
            lower.boundingBox(),
          ]);
          return Boolean(u && l && u.y < l.y);
        })
        .toBe(true);

    // Beta above Alpha.
    await dragRow(gantt, "Beta", row("Alpha"), "top");
    await expect
      .poll(async () =>
        (await kaneo.plan(project)).order.filter((id) => id === a || id === b),
      )
      .toEqual([b, a]);
    await drawnAbove(row("Beta"), row("Alpha"));

    // Gamma into the Sprint, then Alpha out of it, below the divider.
    await dragRow(gantt, "Gamma", row("Alpha"), "below");
    await expect
      .poll(async () => (await kaneo.plan(project)).membership[loose])
      .toBe(sprint);
    await drawnAbove(row("Gamma"), divider);
    await dragRow(gantt, "Alpha", divider, "below");
    await expect
      .poll(async () => (await kaneo.plan(project)).membership[a])
      .toBeUndefined();

    // Dropping a row where it already is changes nothing.
    const rev = (await kaneo.plan(project)).rev;
    await dragRow(gantt, "Beta", row("Beta"), "top");
    expect((await kaneo.plan(project)).rev).toBe(rev);
  });
});
