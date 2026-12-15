import type { Gantt } from "./gantt.js";
import { expect, test } from "./fixtures.js";
import type { Kaneo, Project } from "./kaneo.js";

// DESIGN.md「拖动规则」: only admins edit on the gantt.
// Parent 12/14–12/25 (12 days) in Sprint 1 (12/14–1/8), with Kid 12/16–12/18.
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
  const sprint = await kaneo.sprint(
    project,
    "Sprint 1",
    "2026-12-14",
    "2027-01-08",
    [parent],
  );
  return { parent, kid, sprint };
}

async function dayView(gantt: Gantt, parent: string): Promise<number> {
  await gantt.calendarDays();
  return gantt.perDay(gantt.box(parent), 12);
}

test.describe("dragging", () => {
  test("moves a sub-task, keeping its working days", async ({
    kaneo,
    project,
    open,
  }) => {
    const { parent, kid } = await plan(kaneo, project);
    const gantt = await open("owner");
    const day = await dayView(gantt, parent);

    // Wed–Fri, two days on: Fri–Tue, still three working days.
    await gantt.drag(gantt.bar(kid), 2 * day);
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-18", end: "2026-12-22" });
    await expect.poll(() => gantt.span(kid)).toBe("12/18–12/22");
  });

  test("changes a selected task's start or end by its handles", async ({
    kaneo,
    project,
    open,
  }) => {
    const { parent, kid } = await plan(kaneo, project);
    const gantt = await open("owner");
    const day = await dayView(gantt, parent);

    await gantt.select(gantt.bar(kid));
    await gantt.drag(gantt.handle(kid, "end"), 3 * day);
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-16", end: "2026-12-21" });
    await gantt.drag(gantt.handle(kid, "start"), -1 * day);
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-15", end: "2026-12-21" });
  });

  test("keeps a sub-task inside its parent's box and highlights the box", async ({
    kaneo,
    project,
    open,
  }) => {
    const { parent, kid } = await plan(kaneo, project);
    const gantt = await open("owner");
    const day = await dayView(gantt, parent);

    const start = await gantt.bar(kid).boundingBox();
    if (!start) throw new Error("no bar");
    const { mouse } = gantt.page;
    const x = start.x + start.width / 2;
    const y = start.y + start.height / 2;
    await mouse.move(x, y);
    await mouse.down();
    // A step per day, so it passes the last place that fits.
    await mouse.move(x + 20 * day, y, { steps: 20 });
    await expect(gantt.box(parent)).toHaveClass(/ksg-hit/);
    await mouse.up();
    await expect(gantt.box(parent)).not.toHaveClass(/ksg-hit/);
    // It stays at the last place that fit.
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-23", end: "2026-12-25" });
  });

  test("moves a box with its sub-tasks", async ({ kaneo, project, open }) => {
    const { parent, kid } = await plan(kaneo, project);
    const gantt = await open("owner");
    const day = await dayView(gantt, parent);

    // On the box's head strip, off the sub-task.
    const box = await gantt.box(parent).boundingBox();
    if (!box) throw new Error("no box");
    const { mouse } = gantt.page;
    await mouse.move(box.x + 4, box.y + 8);
    await mouse.down();
    await mouse.move(box.x + 4 + 3 * day, box.y + 8, { steps: 6 });
    await mouse.up();
    // Mon 12/14 + three days is Thu 12/17; ten working days end on 12/30.
    await expect
      .poll(() => kaneo.dates(parent))
      .toEqual({ start: "2026-12-17", end: "2026-12-30" });
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-21", end: "2026-12-23" });
  });

  test("resizes a Sprint by its handles, never smaller than its tasks", async ({
    kaneo,
    project,
    open,
  }) => {
    const { parent, sprint } = await plan(kaneo, project);
    const gantt = await open("owner");
    // The week view shows the whole Sprint.
    const day = await gantt.perDay(gantt.box(parent), 12);
    const sprintOf = async () => (await kaneo.plan(project)).sprints[0];

    await gantt.drag(gantt.handle(sprint, "end"), -30 * day, "move", 0, 30);
    await expect.poll(async () => (await sprintOf())?.end).toBe("2026-12-25");
    await gantt.drag(gantt.handle(sprint, "start"), -2 * day);
    await expect.poll(async () => (await sprintOf())?.start).toBe("2026-12-12");
  });

  test("a click selects, a double-click opens the card", async ({
    kaneo,
    project,
    open,
  }) => {
    const { kid } = await plan(kaneo, project);
    const gantt = await open("owner");
    await gantt.select(gantt.bar(kid));
    await expect(gantt.handle(kid, "end")).toBeVisible();
    await expect(gantt.page).not.toHaveURL(/taskId=/);
    await gantt.bar(kid).dblclick();
    await expect(gantt.page).toHaveURL(
      new RegExp(`taskId=${kid}|/task/${kid}`),
    );
    expect(await kaneo.dates(kid)).toEqual({
      start: "2026-12-16",
      end: "2026-12-18",
    });
  });

  test("moves the selected task with the arrow keys", async ({
    kaneo,
    project,
    open,
  }) => {
    const { kid } = await plan(kaneo, project);
    const gantt = await open("owner");
    await gantt.select(gantt.bar(kid));
    await gantt.page.keyboard.press("ArrowRight");
    // Wed–Fri one working day on: Thu–Mon.
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-17", end: "2026-12-21" });
    await gantt.page.keyboard.press("Shift+ArrowLeft");
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-17", end: "2026-12-18" });
  });
});

test.describe("rows", () => {
  test("two tasks share a row, and a task moves into a Sprint", async ({
    kaneo,
    project,
    open,
  }) => {
    const a = await kaneo.task(project, {
      title: "Alpha",
      start: "2026-12-14",
      end: "2026-12-15",
    });
    const b = await kaneo.task(project, {
      title: "Beta",
      start: "2026-12-14",
      end: "2026-12-16",
    });
    const c = await kaneo.task(project, {
      title: "Gamma",
      start: "2026-12-17",
      end: "2026-12-18",
    });
    const sprint = await kaneo.sprint(
      project,
      "Sprint 1",
      "2026-12-14",
      "2027-01-08",
      [a],
    );
    const gantt = await open("owner");
    const top = async (id: string) =>
      (await gantt.bar(id).boundingBox())?.y ?? 0;

    // Gamma fits after Beta, so it shares Beta's row by itself.
    expect(await top(c)).toBe(await top(b));
    // Beta up onto Alpha's row: it does not fit there, so it is held back.
    // Into the Sprint's empty row under Alpha, it goes.
    await gantt.drag(
      gantt.bar(b),
      0,
      "move",
      (await top(a)) + 32 - (await top(b)),
    );
    await expect
      .poll(async () => (await kaneo.plan(project)).membership[b])
      .toBe(sprint);
    // Gamma up next to Alpha: it fits there.
    await gantt.drag(gantt.bar(c), 0, "move", (await top(a)) - (await top(c)));
    await expect
      .poll(async () => (await kaneo.plan(project)).rows)
      .toMatchObject({ [a]: 0, [c]: 0, [b]: 1 });
    await expect(gantt.page.locator(".ksg-left-item").first()).toContainText(
      "Alpha／Gamma",
    );
    expect(await kaneo.dates(c)).toEqual({
      start: "2026-12-17",
      end: "2026-12-18",
    });
  });
});

test.describe("who may edit", () => {
  test("members select and open, but cannot move anything", async ({
    kaneo,
    project,
    open,
  }) => {
    const { parent, kid } = await plan(kaneo, project);
    const gantt = await open("member");
    const day = await dayView(gantt, parent);
    await expect(gantt.button("Task")).toHaveCount(0);
    await gantt.drag(gantt.bar(kid), 2 * day);
    await gantt.page.keyboard.press("ArrowRight");
    await expect(gantt.page.locator("[data-hit=handle]")).toHaveCount(0);
    await gantt.bar(kid).dblclick();
    await expect(gantt.page).toHaveURL(
      new RegExp(`taskId=${kid}|/task/${kid}`),
    );
    expect(await kaneo.dates(kid)).toEqual({
      start: "2026-12-16",
      end: "2026-12-18",
    });
  });
});
