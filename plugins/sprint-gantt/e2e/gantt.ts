import { expect, type Locator, type Page } from "@playwright/test";
import { NOW } from "./env.js";
import type { Kaneo, Project } from "./kaneo.js";

type Grab = "move" | "start" | "end" | "top";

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

  handle(sprintId: string, mode: "start" | "end"): Locator {
    return this.page.locator(
      `[data-hit=handle][data-id="${sprintId}"][data-mode=${mode}]`,
    );
  }

  blank(sprintId = ""): Locator {
    return this.page.locator(`[data-hit=blank][data-frame="${sprintId}"]`);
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
    await this.page
      .getByRole("checkbox", {
        name: "Hide weekends and holidays",
        exact: true,
      })
      .uncheck();
  }

  // Pixels per day, measured from a shape that spans a known number of days.
  async perDay(shape: Locator, days: number): Promise<number> {
    const box = await shape.boundingBox();
    if (!box) throw new Error("shape is not drawn");
    return box.width / days;
  }

  // Presses on a shape and drags it sideways by whole days, then lets go.
  async drag(
    shape: Locator,
    dx: number,
    grab: Grab = "move",
    dy = 0,
  ): Promise<void> {
    const box = await shape.boundingBox();
    if (!box) throw new Error("shape is not drawn");
    const x =
      grab === "start"
        ? box.x + 2
        : grab === "end"
          ? box.x + box.width - 2
          : box.x + box.width / 2;
    const y = grab === "top" ? box.y + 4 : box.y + box.height / 2;
    const mouse = this.page.mouse;
    await mouse.move(x, y);
    await mouse.down();
    await mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
    await mouse.move(x + dx, y + dy, { steps: 4 });
    await mouse.up();
  }
}
