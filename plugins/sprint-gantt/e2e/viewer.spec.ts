import { expect, test } from "./fixtures.js";

// DESIGN.md「权限」: a guest (viewer) sees the gantt and opens cards, nothing more.
test.describe("a viewer", () => {
  test("sees the plan without any way to change it", async ({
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
      parent,
    });
    await kaneo.sprint(project, "Sprint 1", "2026-12-14", "2027-01-08", [
      parent,
    ]);
    const gantt = await open("viewer");

    await expect(gantt.bar(kid)).toBeVisible();
    await expect(gantt.box(parent)).toBeVisible();
    const page = gantt.page;
    await expect(page.locator("[data-hit=handle]")).toHaveCount(0);
    await expect(page.locator(".ksg-grip")).toHaveCount(0);
    await expect(gantt.button("Sprint")).toHaveCount(0);
    await expect(gantt.button("Status colours")).toHaveCount(0);
    await expect(
      page.getByText("View only: admins change the plan here."),
    ).toBeVisible();
    // The Sprint's name is plain text: no dialog to open.
    await expect(page.locator(".ksg-left-group .ksg-link")).toHaveCount(0);

    await gantt.drag(gantt.bar(kid), 120);
    await gantt.drag(gantt.box(parent), 120);
    expect(await kaneo.dates(kid)).toEqual({
      start: "2026-12-16",
      end: "2026-12-18",
    });
    expect(await kaneo.dates(parent)).toEqual({
      start: "2026-12-14",
      end: "2026-12-25",
    });
  });

  test("opens Kaneo's card by double-clicking a bar", async ({
    kaneo,
    project,
    open,
  }) => {
    const task = await kaneo.task(project, {
      title: "Read me",
      start: "2026-12-15",
      end: "2026-12-17",
    });
    const gantt = await open("viewer");
    await gantt.bar(task).dblclick();
    await expect(gantt.page).toHaveURL(
      new RegExp(`taskId=${task}|/task/${task}`),
    );
  });
});
