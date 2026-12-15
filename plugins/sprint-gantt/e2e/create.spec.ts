import type { Gantt } from "./gantt.js";
import { expect, test } from "./fixtures.js";

// DESIGN.md「在甘特上新建」: the toolbar form finds the first free row.
async function create(
  gantt: Gantt,
  fill: { name: string; where?: string; days?: number; assignee?: string },
) {
  await gantt.button("Task").click();
  const dialog = gantt.page.getByRole("dialog", { name: "New task" });
  await dialog.getByLabel("Task name").fill(fill.name);
  if (fill.where)
    await dialog.getByLabel("Put in").selectOption({ label: fill.where });
  if (fill.days) await dialog.getByLabel("Working days").fill(`${fill.days}`);
  if (fill.assignee)
    await dialog.getByLabel("Assignee").selectOption({ label: fill.assignee });
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toHaveCount(0);
}

test.describe("creating from the toolbar", () => {
  test("a task in today's Sprint, in the first row with room", async ({
    kaneo,
    project,
    open,
  }) => {
    const first = await kaneo.task(project, {
      title: "First",
      start: "2026-12-14",
      end: "2026-12-15",
    });
    const sprint = await kaneo.sprint(
      project,
      "Sprint 1",
      "2026-12-14",
      "2027-01-08",
      [first],
    );
    const gantt = await open("owner");
    await create(gantt, { name: "Second", days: 3, assignee: "佐藤 花子" });

    await expect.poll(async () => (await kaneo.tasks(project)).length).toBe(2);
    const created = (await kaneo.tasks(project)).find((t) => t.id !== first);
    if (!created) throw new Error("no task created");
    expect(created).toMatchObject({ title: "Second" });
    // From today, Tuesday, three working days; First is in the way.
    expect(await kaneo.dates(created.id)).toEqual({
      start: "2026-12-15",
      end: "2026-12-17",
    });
    const after = await kaneo.plan(project);
    expect(after.membership[created.id]).toBe(sprint);
    expect(after.rows[created.id]).toBe(1);
    await expect(gantt.bar(created.id)).toBeVisible();
  });

  test("a sub-task in a free lane of its parent", async ({
    kaneo,
    project,
    open,
  }) => {
    const parent = await kaneo.task(project, {
      title: "Parent",
      start: "2026-12-14",
      end: "2026-12-25",
    });
    await kaneo.task(project, {
      title: "Kid",
      start: "2026-12-15",
      end: "2026-12-16",
      parent,
    });
    const gantt = await open("owner");
    await create(gantt, { name: "New kid", where: "Sub-task of Parent" });

    await expect(
      gantt.page.locator(`[data-hit=bar][data-container="${parent}"]`),
    ).toHaveCount(2);
    const created = (await kaneo.tasks(project)).find(
      (t) => t.title === "New kid",
    );
    if (!created) throw new Error("no sub-task created");
    expect(await kaneo.dates(created.id)).toEqual({
      start: "2026-12-15",
      end: "2026-12-15",
    });
    expect((await kaneo.plan(project)).lanes[created.id]).toBe(1);
  });

  test("a task below the Sprints", async ({ kaneo, project, open }) => {
    await kaneo.sprint(project, "Later", "2027-01-11", "2027-02-05");
    const gantt = await open("owner");
    await create(gantt, { name: "Loose", where: "No Sprint" });
    await expect.poll(async () => (await kaneo.tasks(project)).length).toBe(1);
    const [created] = await kaneo.tasks(project);
    if (!created) throw new Error("no task created");
    expect((await kaneo.plan(project)).membership[created.id]).toBeUndefined();
  });
});
