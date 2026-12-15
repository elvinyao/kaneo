import { expect, test } from "./fixtures.js";

// DESIGN.md「在甘特上新建」: drag out a span on an empty row or inside a box.
test.describe("creating by dragging", () => {
  test("a new row in a Sprint, last in its order", async ({
    kaneo,
    project,
    open,
  }) => {
    const first = await kaneo.task(project, {
      title: "First",
      start: "2026-12-14",
      end: "2026-12-18",
    });
    const sprint = await kaneo.sprint(
      project,
      "Sprint 1",
      "2026-12-14",
      "2027-01-08",
      [first],
    );
    const gantt = await open("member");
    await gantt.calendarDays();

    // The Sprint's handles sit on its first and last day's outer edges.
    const from = await gantt.handle(sprint, "start").boundingBox();
    const to = await gantt.handle(sprint, "end").boundingBox();
    const row = await gantt.blank(sprint).boundingBox();
    if (!from || !to || !row) throw new Error("Sprint not drawn");
    const day = (to.x - from.x) / 26;
    const x = (n: number) => from.x + from.width / 2 + (n + 0.5) * day;
    const y = row.y + row.height / 2;
    const { mouse } = gantt.page;
    await mouse.move(x(2), y);
    await mouse.down();
    await mouse.move(x(3), y, { steps: 4 });
    await expect(gantt.page.locator(".ksg-ghost")).toBeVisible();
    await mouse.move(x(4), y, { steps: 4 });
    await mouse.up();

    await expect.poll(async () => (await kaneo.tasks(project)).length).toBe(2);
    const created = (await kaneo.tasks(project)).find((t) => t.id !== first);
    if (!created) throw new Error("no task created");
    expect(created).toMatchObject({ title: "New task", status: "to-do" });
    expect(await kaneo.dates(created.id)).toEqual({
      start: "2026-12-16",
      end: "2026-12-18",
    });
    const after = await kaneo.plan(project);
    expect(after.membership[created.id]).toBe(sprint);
    expect(after.order.indexOf(created.id)).toBeGreaterThan(
      after.order.indexOf(first),
    );
    // The new card opens for its title.
    await expect(gantt.page).toHaveURL(
      new RegExp(`taskId=${created.id}|/task/${created.id}`),
    );
  });

  test("a sub-task inside a box, within the box's dates", async ({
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
      start: "2026-12-14",
      end: "2026-12-15",
      parent,
    });
    const gantt = await open("member");
    await gantt.calendarDays();

    const box = await gantt.box(parent).boundingBox();
    if (!box) throw new Error("box not drawn");
    const day = box.width / 12;
    const y = box.y + box.height - 8;
    const { mouse } = gantt.page;
    // From 12/21 to past the box's end: the new sub-task stops at 12/25.
    await mouse.move(box.x + 7.5 * day, y);
    await mouse.down();
    await mouse.move(box.x + 14.5 * day, y, { steps: 8 });
    await mouse.up();

    await expect(
      gantt.page.locator(`[data-hit=bar][data-container="${parent}"]`),
    ).toHaveCount(2);
    const created = (await kaneo.tasks(project)).find(
      (t) => t.title === "New task",
    );
    if (!created) throw new Error("no sub-task created");
    expect(await kaneo.dates(created.id)).toEqual({
      start: "2026-12-21",
      end: "2026-12-25",
    });
  });

  test("a loose row below the Sprints", async ({ kaneo, project, open }) => {
    await kaneo.task(project, {
      title: "Loose",
      start: "2026-12-14",
      end: "2026-12-16",
    });
    const gantt = await open("member");
    await gantt.calendarDays();
    const row = await gantt.blank("").boundingBox();
    const loose = await gantt.page
      .locator("[data-hit=box]")
      .first()
      .boundingBox();
    if (!row || !loose) throw new Error("rows not drawn");
    const day = loose.width / 3;
    const y = row.y + row.height / 2;
    await gantt.page.mouse.move(loose.x + 1.5 * day, y);
    await gantt.page.mouse.down();
    await gantt.page.mouse.move(loose.x + 3.5 * day, y, { steps: 6 });
    await gantt.page.mouse.up();

    await expect.poll(async () => (await kaneo.tasks(project)).length).toBe(2);
    const created = (await kaneo.tasks(project)).find(
      (t) => t.title === "New task",
    );
    if (!created) throw new Error("no task created");
    expect(await kaneo.dates(created.id)).toEqual({
      start: "2026-12-15",
      end: "2026-12-17",
    });
    expect((await kaneo.plan(project)).membership[created.id]).toBeUndefined();
  });
});
