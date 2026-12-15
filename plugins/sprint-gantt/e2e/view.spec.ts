import { expect, test } from "./fixtures.js";

// DESIGN.md「甘特视图」: rows, colours, scales and each person's view settings.
test.describe("the view", () => {
  test("starts in Week with rows folded and keeps each person's choices", async ({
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
      start: "2026-12-16",
      end: "2026-12-18",
      parent,
    });
    await kaneo.sprint(project, "Sprint 1", "2026-12-14", "2027-01-08", [
      parent,
    ]);

    const gantt = await open("member");
    const page = gantt.page;
    const scale = page.getByRole("group", { name: "Scale", exact: true });
    await expect(
      scale.getByRole("button", { name: "Week", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".ksg-left-kid")).toHaveCount(0);

    await page
      .getByRole("button", { name: "Parent", exact: true, expanded: false })
      .click();
    await expect(page.locator(".ksg-left-kid")).toHaveCount(1);
    await gantt.scale("Day");
    await page
      .getByRole("button", { name: "Sprint 1", exact: true, expanded: true })
      .click();
    await expect(gantt.box(parent)).toHaveCount(0);

    await page.reload();
    await expect(
      scale.getByRole("button", { name: "Day", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("button", {
        name: "Sprint 1",
        exact: true,
        expanded: false,
      }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Sprint 1", exact: true, expanded: false })
      .click();
    await expect(page.locator(".ksg-left-kid")).toHaveCount(1);

    // Someone else still gets the defaults.
    const other = await open("owner");
    await expect(
      other.page
        .getByRole("group", { name: "Scale", exact: true })
        .getByRole("button", { name: "Week", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(other.page.locator(".ksg-left-kid")).toHaveCount(0);
  });

  test("colours bars by status and marks late ones", async ({
    kaneo,
    project,
    open,
  }) => {
    const [todo, doing, done] = ["to-do", "in-progress", "done"];
    expect(project.columns).toEqual(
      expect.arrayContaining([todo, doing, done]),
    );
    const parent = await kaneo.task(project, {
      title: "Parent",
      start: "2026-12-01",
      end: "2026-12-31",
    });
    const kid = (title: string, start: string, end: string, status?: string) =>
      kaneo.task(project, { title, start, end, status, parent });
    const late = await kid("Late", "2026-12-07", "2026-12-10", todo);
    const finished = await kid("Finished", "2026-12-07", "2026-12-10", done);
    const going = await kid("Going", "2026-12-14", "2026-12-18", doing);
    const waiting = await kid("Waiting", "2026-12-21", "2026-12-23", todo);

    const gantt = await open("member");
    const bar = (id: string) =>
      gantt.page.locator(".ksg-bar", { has: gantt.bar(id) });
    await expect(bar(late)).toHaveClass(/ksg-bar--late/);
    await expect(bar(finished)).toHaveClass(/ksg-bar--done/);
    await expect(bar(going)).toHaveClass(/ksg-bar--doing/);
    await expect(bar(waiting)).toHaveClass(/ksg-bar--todo/);
    // Overlapping sub-tasks stack in lanes inside one row.
    const a = await gantt.bar(late).boundingBox();
    const b = await gantt.bar(finished).boundingBox();
    expect(a?.y).not.toBe(b?.y);
  });

  test("draws today's line in every scale", async ({
    kaneo,
    project,
    open,
  }) => {
    await kaneo.task(project, {
      title: "Now",
      start: "2026-12-14",
      end: "2026-12-18",
    });
    const gantt = await open("member");
    for (const name of ["Day", "Week", "Month", "Quarter"] as const) {
      await gantt.scale(name);
      await expect(gantt.page.locator(".ksg-today")).toHaveCount(1);
    }
  });

  test("hides weekends only in Day view, leaving a marker", async ({
    kaneo,
    project,
    open,
  }) => {
    await kaneo.task(project, {
      title: "Span",
      start: "2026-12-14",
      end: "2026-12-25",
    });
    const gantt = await open("member");
    const page = gantt.page;
    const hide = page.getByRole("checkbox", {
      name: "Hide weekends and holidays",
      exact: true,
    });
    await expect(hide).toHaveCount(0);

    // Day view starts with them hidden: a dashed marker where they were.
    await gantt.scale("Day");
    await expect(hide).toBeChecked();
    await expect(page.locator(".ksg-weekend")).toHaveCount(0);
    await expect(page.locator(".ksg-gap").first()).toBeAttached();
    await hide.uncheck();
    await expect(page.locator(".ksg-weekend").first()).toBeVisible();
    await expect(page.locator(".ksg-gap")).toHaveCount(0);
    await hide.check();

    await gantt.scale("Week");
    await expect(hide).toHaveCount(0);
    await expect(page.locator(".ksg-gap")).toHaveCount(0);
  });

  test("pages back and forth and returns to today", async ({
    kaneo,
    project,
    open,
  }) => {
    await kaneo.task(project, {
      title: "Now",
      start: "2026-12-14",
      end: "2026-12-18",
    });
    const gantt = await open("member");
    const today = gantt.page.locator(".ksg-today");
    await gantt.button("Next").click();
    await gantt.button("Next").click();
    await expect(today).toHaveCount(0);
    await gantt.button("Today").click();
    await expect(today).toHaveCount(1);
    await gantt.button("Previous").click();
    await gantt.button("Previous").click();
    await expect(today).toHaveCount(0);
  });
});
