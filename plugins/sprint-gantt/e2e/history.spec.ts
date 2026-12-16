import type { Gantt } from "./gantt.js";
import { expect, test } from "./fixtures.js";
import type { Kaneo, Project } from "./kaneo.js";

// DESIGN.md「版本管理」and「已知限制」(pull back).
async function plan(kaneo: Kaneo, project: Project) {
  const parent = await kaneo.task(project, {
    title: "Parent",
    start: "2026-12-14",
    end: "2026-12-25",
  });
  const kid = await kaneo.task(project, {
    title: "Kid",
    start: "2026-12-16",
    end: "2026-12-18",
    parent,
  });
  return { parent, kid };
}

async function moveKid(
  gantt: Gantt,
  parent: string,
  kid: string,
  days: number,
) {
  await gantt.calendarDays();
  const day = await gantt.perDay(gantt.box(parent), 12);
  await gantt.drag(gantt.bar(kid), days * day);
}

const history = (gantt: Gantt) =>
  gantt.page.getByRole("dialog", { name: "History", exact: true });

test.describe("history", () => {
  test("logs a drag and restores one task's dates", async ({
    kaneo,
    project,
    open,
  }) => {
    const { parent, kid } = await plan(kaneo, project);
    const gantt = await open("owner");
    await moveKid(gantt, parent, kid, 2);
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-18", end: "2026-12-22" });

    await gantt.button("History").click();
    const changes = history(gantt).getByRole("region", {
      name: "Changes",
      exact: true,
    });
    const entry = changes
      .getByRole("listitem")
      .filter({ hasText: "Kid" })
      .first();
    await expect(entry).toContainText("12/16–12/18 → 12/18–12/22");
    await expect(entry).toContainText("山田 太郎");
    await entry
      .getByRole("button", { name: "Restore these dates", exact: true })
      .click();
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-16", end: "2026-12-18" });
    // The restore is itself a change.
    await expect(changes.getByRole("listitem").first()).toContainText(
      "12/18–12/22 → 12/16–12/18",
    );
  });

  test("saves a named version and shows it read-only", async ({
    kaneo,
    project,
    open,
  }) => {
    const { parent, kid } = await plan(kaneo, project);
    const gantt = await open("owner");
    await gantt.button("History").click();
    const dialog = history(gantt);
    await dialog.getByLabel("Version name").fill("Before the move");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    const version = dialog
      .getByRole("region", { name: "Versions", exact: true })
      .getByRole("button", { name: /Before the move/ });
    await expect(version).toBeVisible();
    await dialog.getByRole("button", { name: "Close", exact: true }).click();

    // Onto Saturday: it starts on Monday, still three working days.
    await moveKid(gantt, parent, kid, 3);
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-21", end: "2026-12-23" });

    await gantt.button("History").click();
    await version.click();
    const page = gantt.page;
    await expect(page.locator(".ksg-past")).toHaveText("Before the move");
    await expect(gantt.span(kid)).resolves.toBe("12/16–12/18");
    await expect(page.locator("[data-hit=handle]")).toHaveCount(0);
    await expect(page.getByRole("form", { name: "New task" })).toHaveCount(0);
    // A row's restore puts back its tasks and their sub-tasks.
    await page
      .locator(".ksg-left-item", { hasText: "Parent" })
      .getByRole("button", { name: "Restore these dates", exact: true })
      .click();
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-16", end: "2026-12-18" });

    await gantt.button("Back to now").click();
    await expect(page.locator(".ksg-past")).toHaveCount(0);
    await expect(page.getByRole("form", { name: "New task" })).toBeVisible();
  });

  test("an admin restores a whole version", async ({
    kaneo,
    project,
    open,
  }) => {
    const { parent, kid } = await plan(kaneo, project);
    const sprint = await kaneo.sprint(
      project,
      "Sprint 1",
      "2026-12-14",
      "2027-01-08",
      [parent],
    );
    const gantt = await open("owner");
    await gantt.button("History").click();
    const dialog = history(gantt);
    await dialog.getByLabel("Version name").fill("Baseline");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    const version = dialog
      .getByRole("region", { name: "Versions", exact: true })
      .getByRole("button", { name: /Baseline/ });
    await expect(version).toBeVisible();
    await dialog.getByRole("button", { name: "Close", exact: true }).click();

    await moveKid(gantt, parent, kid, 4);
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-21", end: "2026-12-23" });
    const { rev, rows, lanes } = await kaneo.plan(project);
    await kaneo.call(
      "PUT",
      `plugins/sprint-gantt/projects/${project.id}/arrangement`,
      { rev, membership: {}, rows, lanes },
    );

    await gantt.page.reload();
    await gantt.button("History").click();
    await version.click();
    await gantt.button("Restore this version").click();
    await gantt.button("Replace the current plan (1 task(s) change)").click();
    await expect(gantt.page.locator(".ksg-past")).toHaveCount(0);
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-16", end: "2026-12-18" });
    expect((await kaneo.plan(project)).membership[parent]).toBe(sprint);
    // Today's plan was kept first, so the restore can be undone.
    const versions: { name: string | null }[] = await kaneo.call(
      "GET",
      `plugins/sprint-gantt/projects/${project.id}/versions`,
    );
    expect(versions.map((v) => v.name)).toContain("Before restoring Baseline");
  });

  test("pulls back a sub-task changed outside the gantt", async ({
    kaneo,
    project,
    open,
  }) => {
    const { parent, kid } = await plan(kaneo, project);
    // As if someone set the due date on the card: past the parent's 12/25.
    await kaneo.setDates(kid, "2026-12-24", "2026-12-28");
    const gantt = await open("owner");

    const bar = gantt.page.locator(".ksg-bar", { has: gantt.bar(kid) });
    await expect(bar).toHaveClass(/ksg-flagged/);
    await expect(gantt.box(parent)).toHaveClass(/ksg-flagged/);
    await gantt.button("Pull back 1").click();
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-21", end: "2026-12-25" });
    await expect(gantt.button("Pull back 1")).toHaveCount(0);
    await expect(bar).not.toHaveClass(/ksg-flagged/);
  });
});
