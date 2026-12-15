import type { Gantt } from "./gantt.js";
import { expect, test } from "./fixtures.js";
import type { Kaneo, Project } from "./kaneo.js";

// DESIGN.md「拖动规则」.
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
  test("moves a sub-task by whole days", async ({ kaneo, project, open }) => {
    const { parent, kid } = await plan(kaneo, project);
    const gantt = await open("member");
    const day = await dayView(gantt, parent);

    await gantt.drag(gantt.bar(kid), 2 * day);
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-18", end: "2026-12-20" });
    await expect.poll(() => gantt.span(kid)).toBe("12/18–12/20");
  });

  test("snaps to working days while weekends are hidden", async ({
    kaneo,
    project,
    open,
  }) => {
    const { parent, kid } = await plan(kaneo, project);
    const gantt = await open("member");
    await gantt.scale("Day");
    // Mon 12/14 – Fri 12/25 shows as ten working days.
    const day = await gantt.perDay(gantt.box(parent), 10);

    // Wed–Fri, two working days on: Fri–Tue, still three working days.
    await gantt.drag(gantt.bar(kid), 2 * day);
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-18", end: "2026-12-22" });
  });

  test("changes a sub-task's start or end by its edges", async ({
    kaneo,
    project,
    open,
  }) => {
    const { parent, kid } = await plan(kaneo, project);
    const gantt = await open("member");
    const day = await dayView(gantt, parent);

    await gantt.drag(gantt.bar(kid), 3 * day, "end");
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-16", end: "2026-12-21" });
    await gantt.drag(gantt.bar(kid), -1 * day, "start");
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
    const gantt = await open("member");
    const day = await dayView(gantt, parent);

    const start = await gantt.bar(kid).boundingBox();
    if (!start) throw new Error("no bar");
    const { mouse } = gantt.page;
    await mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await mouse.down();
    await mouse.move(
      start.x + start.width / 2 + 20 * day,
      start.y + start.height / 2,
      {
        steps: 8,
      },
    );
    await expect(gantt.box(parent)).toHaveClass(/ksg-hit/);
    await mouse.up();
    await expect(gantt.box(parent)).not.toHaveClass(/ksg-hit/);
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-23", end: "2026-12-25" });
  });

  test("moves a row with its sub-tasks by the box's top strip", async ({
    kaneo,
    project,
    open,
  }) => {
    const { parent, kid } = await plan(kaneo, project);
    const gantt = await open("member");
    const day = await dayView(gantt, parent);

    await gantt.drag(gantt.box(parent), 3 * day, "top");
    await expect
      .poll(() => kaneo.dates(parent))
      .toEqual({ start: "2026-12-17", end: "2026-12-28" });
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-19", end: "2026-12-21" });
  });

  test("does not shrink a row past its sub-tasks", async ({
    kaneo,
    project,
    open,
  }) => {
    const { parent, kid } = await plan(kaneo, project);
    const gantt = await open("member");
    const day = await dayView(gantt, parent);

    await gantt.drag(gantt.box(parent), -10 * day, "end");
    await expect
      .poll(() => kaneo.dates(parent))
      .toEqual({ start: "2026-12-14", end: "2026-12-18" });
    expect(await kaneo.dates(kid)).toEqual({
      start: "2026-12-16",
      end: "2026-12-18",
    });
  });

  test("keeps a row inside its Sprint", async ({ kaneo, project, open }) => {
    const { parent, kid } = await plan(kaneo, project);
    const gantt = await open("member");
    const day = await dayView(gantt, parent);

    await gantt.drag(gantt.box(parent), 40 * day, "top");
    await expect
      .poll(() => kaneo.dates(parent))
      .toEqual({ start: "2026-12-28", end: "2027-01-08" });
    await expect
      .poll(() => kaneo.dates(kid))
      .toEqual({ start: "2026-12-30", end: "2027-01-01" });
  });

  test("resizes a Sprint by its handles, never smaller than its rows", async ({
    kaneo,
    project,
    open,
  }) => {
    const { parent, sprint } = await plan(kaneo, project);
    const gantt = await open("member");
    const day = await dayView(gantt, parent);
    const sprintOf = async () => (await kaneo.plan(project)).sprints[0];

    await gantt.drag(gantt.handle(sprint, "end"), -30 * day);
    await expect.poll(async () => (await sprintOf())?.end).toBe("2026-12-25");
    await gantt.drag(gantt.handle(sprint, "start"), -2 * day);
    await expect.poll(async () => (await sprintOf())?.start).toBe("2026-12-12");
  });

  test("a click without moving opens the card instead", async ({
    kaneo,
    project,
    open,
  }) => {
    const { kid } = await plan(kaneo, project);
    const gantt = await open("member");
    await gantt.drag(gantt.bar(kid), 1);
    await expect(gantt.page).toHaveURL(
      new RegExp(`taskId=${kid}|/task/${kid}`),
    );
    expect(await kaneo.dates(kid)).toEqual({
      start: "2026-12-16",
      end: "2026-12-18",
    });
  });
});
