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
    // One quick jump far past the end: it still stops at the edge.
    await mouse.move(x + 20 * day, y, { steps: 2 });
    await expect(gantt.box(parent)).toHaveClass(/ksg-hit/);
    await mouse.up();
    await expect(gantt.box(parent)).not.toHaveClass(/ksg-hit/);
    // Against the parent's end, not short of it.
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
  test("each top-level task keeps its own row, reorders, and moves into a Sprint", async ({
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

    // Even non-overlapping top-level tasks sit on separate rows.
    expect(await top(c)).toBeGreaterThan(await top(b));
    // Drag Beta into the middle of the Sprint's slim empty row under Alpha:
    // a bar sits 6px into its 32px row, and Beta is grabbed 10px down.
    await gantt.drag(
      gantt.bar(b),
      0,
      "move",
      (await top(a)) + 21 - (await top(b)),
    );
    await expect
      .poll(async () => (await kaneo.plan(project)).membership[b])
      .toBe(sprint);
    // Drag Gamma onto Alpha's row: it moves above Alpha, each on its own row.
    await gantt.drag(gantt.bar(c), 0, "move", (await top(a)) - (await top(c)));
    await expect
      .poll(async () => (await kaneo.plan(project)).rows)
      .toMatchObject({ [c]: 0, [a]: 1, [b]: 2 });
    await expect(gantt.page.locator(".ksg-left-head .ksg-link")).toHaveText([
      "Gamma",
      "Alpha",
      "Beta",
    ]);
    expect(await kaneo.dates(c)).toEqual({
      start: "2026-12-17",
      end: "2026-12-18",
    });
  });

  test("expands sub-tasks in the left column, reparents via grip, and restores from history", async ({
    kaneo,
    project,
    open,
  }) => {
    const { parent } = await plan(kaneo, project);
    const loose = await kaneo.task(project, {
      title: "Loose",
      start: "2026-12-21",
      end: "2026-12-22",
    });
    const gantt = await open("owner");
    const page = gantt.page;

    // Sub-tasks are expanded in the left column by default and can be folded.
    await expect(page.locator(".ksg-left-kid")).toHaveCount(1);
    await expect(page.locator(".ksg-left-kid")).toContainText("Kid");
    await page
      .getByRole("button", { name: "Parent", exact: true, expanded: true })
      .click();
    await expect(page.locator(".ksg-left-kid")).toHaveCount(0);
    await page
      .getByRole("button", { name: "Parent", exact: true, expanded: false })
      .click();
    await expect(page.locator(".ksg-left-kid")).toHaveCount(1);

    // Drag Loose's grip onto the middle of Parent's head row.
    const grip = await page
      .getByRole("button", { name: "Move Loose", exact: true })
      .boundingBox();
    const head = await page
      .locator(".ksg-left-item", { hasText: "Parent" })
      .locator(".ksg-left-head")
      .boundingBox();
    if (!grip || !head) throw new Error("row not drawn");
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(head.x + head.width / 2, head.y + head.height / 2, {
      steps: 8,
    });
    await page.mouse.up();

    const parentOfLoose = async () => {
      const links: {
        sourceTaskId: string;
        targetTaskId: string;
        relationType: string;
      }[] = await kaneo.call("GET", `task-relation/project/${project.id}`);
      return links.find(
        (r) => r.relationType === "subtask" && r.targetTaskId === loose,
      )?.sourceTaskId;
    };
    await expect.poll(parentOfLoose).toBe(parent);
    await expect(page.locator(".ksg-left-kid")).toHaveCount(2);

    // Restore from the History dialog.
    await gantt.button("History").click();
    const dialog = page.getByRole("dialog", { name: "History", exact: true });
    const entry = dialog
      .getByRole("listitem")
      .filter({ hasText: "Loose" })
      .first();
    await expect(entry).toContainText("(top level) → Parent");
    await entry
      .getByRole("button", {
        name: "Put back under the earlier parent",
        exact: true,
      })
      .click();
    await expect.poll(parentOfLoose).toBeUndefined();
    await expect(page.locator(".ksg-left-kid")).toHaveCount(1);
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
    await expect(
      gantt.page.getByRole("form", { name: "New task" }),
    ).toHaveCount(0);
    await gantt.drag(gantt.bar(kid), 2 * day);
    await gantt.page.keyboard.press("ArrowRight");
    await expect(gantt.page.locator("[data-hit=handle]")).toHaveCount(0);
    await expect(gantt.page.locator(".ksg-grip")).toHaveCount(0);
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
