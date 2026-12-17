import { expect, test } from "./fixtures.js";

// Kaneo's toolbar filters change only what the gantt draws: the tasks they
// hide keep their Sprint and row while the shown ones are moved.
test.describe("filters", () => {
  test("a task the search hides keeps its Sprint and row when another moves", async ({
    kaneo,
    project,
    open,
  }) => {
    const a = await kaneo.task(project, {
      title: "Shown A",
      start: "2026-12-14",
      end: "2026-12-15",
    });
    const h = await kaneo.task(project, {
      title: "Hidden H",
      start: "2026-12-16",
      end: "2026-12-17",
    });
    const b = await kaneo.task(project, {
      title: "Shown B",
      start: "2026-12-17",
      end: "2026-12-18",
    });
    const sprint = await kaneo.sprint(
      project,
      "Sprint 1",
      "2026-12-14",
      "2027-01-08",
      [a, h, b],
    );
    await kaneo.arrange(project, { [a]: 0, [h]: 1, [b]: 2 });
    const gantt = await open("owner");
    await expect(gantt.bar(h)).toBeVisible();

    await gantt.search("Shown");
    await expect(gantt.bar(h)).toHaveCount(0);
    await expect(gantt.bar(b)).toBeVisible();
    const top = async (id: string) =>
      (await gantt.bar(id).boundingBox())?.y ?? 0;
    // Drag Shown B onto Shown A's row: it moves above it.
    await gantt.drag(gantt.bar(b), 0, "move", (await top(a)) - (await top(b)));
    await expect.poll(async () => (await kaneo.plan(project)).rows[b]).toBe(0);
    const plan = await kaneo.plan(project);
    expect(plan.rows).toEqual({ [b]: 0, [a]: 1, [h]: 2 });
    expect(plan.membership[h]).toBe(sprint);

    // With the search cleared, Hidden H is back in Sprint 1, under Shown A.
    await gantt.search("");
    await expect(gantt.page.locator(".ksg-left-head .ksg-link")).toHaveText([
      "Shown B",
      "Shown A",
      "Hidden H",
    ]);
    const row = await gantt.row("Hidden H").boundingBox();
    const divider = await gantt.page.locator(".ksg-left-divider").boundingBox();
    if (!row || !divider) throw new Error("left column not drawn");
    expect(row.y).toBeLessThan(divider.y);
  });
});
