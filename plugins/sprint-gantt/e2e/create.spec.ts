import type { Gantt } from "./gantt.js";
import { expect, test } from "./fixtures.js";

// DESIGN.md「在甘特上新建」: the toolbar form finds the first free row.
async function create(
  gantt: Gantt,
  fill: { name: string; where?: string; days?: number; assignee?: string },
) {
  const form = gantt.page.getByRole("form", { name: "New task" });
  const name = form.getByLabel("Task name");
  await name.fill(fill.name);
  if (fill.where) {
    await form.getByRole("button", { name: "Put in" }).click();
    await form.getByLabel("Find a Sprint or task").fill(fill.where);
    await form.getByRole("button", { name: fill.where, exact: true }).click();
  }
  if (fill.days) await form.getByLabel("Working days").fill(`${fill.days}`);
  if (fill.assignee)
    await form.getByLabel("Assignee").selectOption({ label: fill.assignee });
  await form.getByRole("button", { name: "Add" }).click();
  await expect(name).toHaveValue("");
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

  test("a task under the selected one only while it stays selected", async ({
    kaneo,
    project,
    open,
  }) => {
    const first = await kaneo.task(project, {
      title: "First",
      start: "2026-12-14",
      end: "2026-12-16",
    });
    await kaneo.sprint(project, "Sprint 1", "2026-12-14", "2027-01-08", [
      first,
    ]);
    const gantt = await open("owner");
    const place = gantt.page
      .getByRole("form", { name: "New task" })
      .getByRole("button", { name: "Put in" });
    await gantt.select(gantt.bar(first));
    await expect(place).toHaveText("Sub-task of First");
    // A click on empty timeline lets go of it.
    const canvas = await gantt.page.locator(".ksg-canvas").boundingBox();
    if (!canvas) throw new Error("no timeline");
    await gantt.page.mouse.click(canvas.x + 20, canvas.y + canvas.height - 10);
    await expect(place).toHaveText("Sprint 1 (top level)");
    await create(gantt, { name: "Second" });
    await expect.poll(async () => (await kaneo.tasks(project)).length).toBe(2);
    const created = (await kaneo.tasks(project)).find((t) => t.id !== first);
    if (!created) throw new Error("no task created");
    // Its own row under First, not a sub-task of it.
    await expect(gantt.bar(created.id)).toBeVisible();
    await expect(gantt.box(first)).toHaveCount(0);
    expect((await kaneo.plan(project)).rows).toMatchObject({
      [first]: 0,
      [created.id]: 1,
    });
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
      end: "2026-12-17",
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

  test("archives a selected parent on a second click, keeps its sub-task, and undoes it", async ({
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
      start: "2026-12-15",
      end: "2026-12-16",
      parent,
    });
    const sprint = await kaneo.sprint(
      project,
      "Sprint 1",
      "2026-12-14",
      "2027-01-08",
      [parent],
    );
    const gantt = await open("owner");
    const status = await kaneo.status(parent);
    await gantt.select(gantt.box(parent));
    await gantt.button("Archive selected").click();
    await gantt
      .button("Archive “Parent”; its 1 sub-tasks stay in its place")
      .click();
    // Archived in Kaneo, not deleted: off the board, and back with one click.
    await expect
      .poll(async () => (await kaneo.tasks(project)).map((t) => t.id))
      .toEqual([kid]);
    expect(await kaneo.status(parent)).toBe("archived");
    await expect(gantt.bar(kid)).toBeVisible();
    // The sub-task stays in the parent's Sprint.
    expect((await kaneo.plan(project)).membership[kid]).toBe(sprint);
    await gantt.button("Undo").click();
    await expect.poll(() => kaneo.status(parent)).toBe(status);
    await expect(gantt.box(parent)).toBeVisible();
  });
});
