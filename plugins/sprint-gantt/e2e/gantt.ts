import { expect, type Locator, type Page } from "@playwright/test";
import { NOW } from "./env.js";
import type { Kaneo, Project } from "./kaneo.js";

type Grab = "move" | "start" | "end";

// The Sprint gantt in one signed-in browser, driven like a person would.
export class Gantt {
  constructor(readonly page: Page) {}

  static async open(
    page: Page,
    kaneo: Kaneo,
    project: Project,
  ): Promise<Gantt> {
    await page.clock.setFixedTime(NOW);
    const gantt = new Gantt(page);
    await page.goto(gantt.url(kaneo, project));
    await expect(page.locator(".ksg-timeline")).toBeVisible();
    return gantt;
  }

  url(kaneo: Kaneo, project: Project): string {
    return `/dashboard/workspace/${kaneo.workspaceId}/project/${project.id}/plugin/sprint-gantt/sprint-gantt`;
  }

  bar(id: string): Locator {
    return this.page.locator(`[data-hit=bar][data-id="${id}"]`);
  }

  box(id: string): Locator {
    return this.page.locator(`[data-hit=box][data-id="${id}"]`);
  }

  // The handles of a Sprint, or of the selected task or box.
  handle(id: string, mode: "start" | "end"): Locator {
    return this.page.locator(
      `[data-hit=handle][data-id="${id}"][data-mode=${mode}]`,
    );
  }

  // Selects a task with a click, which shows its handles.
  async select(shape: Locator): Promise<void> {
    const box = await shape.boundingBox();
    if (!box) throw new Error("shape is not drawn");
    await this.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }

  button(name: string): Locator {
    return this.page.getByRole("button", { name, exact: true });
  }

  // The left column's row for a task: its title link.
  row(title: string): Locator {
    return this.page
      .locator(".ksg-left")
      .getByRole("button", { name: title, exact: true })
      .last();
  }

  // The dates a bar shows on hover, for example "12/16–12/18".
  async span(id: string): Promise<string> {
    const tip = (await this.bar(id).locator("title").textContent()) ?? "";
    return tip.split("  ")[1] ?? "";
  }

  // Types in the search of Kaneo's toolbar, which leaves the tasks that do
  // not match out of the gantt; an empty text clears it.
  async search(text: string): Promise<void> {
    const field = this.page.getByRole("searchbox", {
      name: "Search tasks",
      exact: true,
    });
    if (!(await field.isVisible()))
      await this.page
        .getByRole("button", { name: "Search tasks", exact: true })
        .click();
    await field.fill(text);
  }

  async scale(name: "Day" | "Week" | "Month" | "Quarter"): Promise<void> {
    await this.page
      .getByRole("group", { name: "Scale", exact: true })
      .getByRole("button", { name })
      .click();
  }

  // Day view with weekends and holidays shown, so every day is equally wide.
  // (Day view hides them by default.)
  async calendarDays(): Promise<void> {
    await this.scale("Day");
    for (const name of ["Hide weekends", "Hide holidays"])
      await this.page.getByRole("checkbox", { name, exact: true }).uncheck();
  }

  // Pixels per day, measured from a shape that spans a known number of days.
  async perDay(shape: Locator, days: number): Promise<number> {
    const box = await shape.boundingBox();
    if (!box) throw new Error("shape is not drawn");
    return box.width / days;
  }

  // Presses on a shape and drags it by dx and dy pixels in `steps` moves,
  // then lets go. A drag that is held back keeps the last place that fit, so
  // such drags need a step per day.
  async drag(
    shape: Locator,
    dx: number,
    grab: Grab = "move",
    dy = 0,
    steps = 8,
  ): Promise<void> {
    const box = await shape.boundingBox();
    if (!box) throw new Error("shape is not drawn");
    const x =
      grab === "start"
        ? box.x + 2
        : grab === "end"
          ? box.x + box.width - 2
          : box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const mouse = this.page.mouse;
    await mouse.move(x, y);
    await mouse.down();
    await mouse.move(x + dx, y + dy, { steps });
    await mouse.up();
  }
}
