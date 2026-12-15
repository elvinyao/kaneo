import { expect, test } from "./fixtures.js";

// DESIGN.md「看板状态」and「假日」: settings only an admin may change.
test.describe("admin settings", () => {
  test("status colours are set by an admin and change the bars", async ({
    kaneo,
    project,
    open,
  }) => {
    const parent = await kaneo.task(project, {
      title: "Parent",
      start: "2026-12-14",
      end: "2026-12-25",
    });
    const kid = await kaneo.task(project, {
      title: "Kid",
      start: "2026-12-16",
      end: "2026-12-18",
      status: "in-progress",
      parent,
    });
    const member = await open("member");
    await expect(member.button("Status colours")).toHaveCount(0);

    const owner = await open("owner");
    const bar = owner.page.locator(".ksg-bar", { has: owner.bar(kid) });
    await expect(bar).toHaveClass(/ksg-bar--doing/);
    await owner.button("Status colours").click();
    const dialog = owner.page.getByRole("dialog", {
      name: "Status colours",
      exact: true,
    });
    await dialog
      .getByRole("combobox", { name: /In Progress/i })
      .selectOption("canceled");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(bar).toHaveClass(/ksg-bar--canceled/);
    expect((await kaneo.plan(project)).rev).toBeGreaterThan(0);
  });

  test("an admin adds a company holiday and the Day view shades it", async ({
    kaneo,
    project,
    open,
  }) => {
    await kaneo.task(project, {
      title: "Span",
      start: "2026-12-14",
      end: "2026-12-25",
    });
    const holidays = `plugins/sprint-gantt/workspaces/${kaneo.workspaceId}/holidays`;
    const before = await kaneo.call("GET", holidays);
    try {
      const gantt = await open("owner");
      await gantt.calendarDays();
      const shaded = gantt.page.locator(".ksg-holiday");
      const count = await shaded.count();

      const settings = gantt.page;
      await settings.goto("/dashboard/settings/workspace/plugins");
      const company = settings.getByRole("region", {
        name: "Company holidays",
        exact: true,
      });
      await company.getByLabel("Date").fill("2026-12-16");
      await company.getByLabel("Name").fill("Founders' day");
      await company.getByRole("button", { name: "Add", exact: true }).click();
      await expect(
        company.getByRole("button", { name: "Remove 2026-12-16", exact: true }),
      ).toBeVisible();

      await settings.goto(gantt.url(kaneo, project));
      await expect(shaded).toHaveCount(count + 1);

      await settings.goto("/dashboard/settings/workspace/plugins");
      await company
        .getByRole("button", { name: "Remove 2026-12-16", exact: true })
        .click();
      await expect(
        company.getByRole("button", { name: "Remove 2026-12-16", exact: true }),
      ).toHaveCount(0);
    } finally {
      await kaneo.call("PUT", `${holidays}/company`, {
        holidays: before.company,
      });
    }
  });

  test("members see the holiday lists but cannot change them", async ({
    open,
  }) => {
    const gantt = await open("member");
    const settings = gantt.page;
    await settings.goto("/dashboard/settings/workspace/plugins");
    const statutory = settings.getByRole("region", {
      name: "Public holidays",
      exact: true,
    });
    await expect(statutory).toContainText("2027-01-01");
    await expect(
      settings.getByRole("button", { name: "Add", exact: true }),
    ).toHaveCount(0);
    await expect(
      settings.getByRole("button", { name: "Upload CSV", exact: true }),
    ).toHaveCount(0);
  });
});
