import { expect, test } from "./fixtures.js";

// Kaneo's live updates reach the gantt: another person's change shows up
// without reloading.
test("a viewer sees an editor's drag without reloading", async ({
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
    start: "2026-12-16",
    end: "2026-12-18",
    parent,
  });
  const viewer = await open("viewer");
  const editor = await open("member");
  await expect.poll(() => viewer.span(kid)).toBe("12/16–12/18");

  await editor.calendarDays();
  const day = await editor.perDay(editor.box(parent), 12);
  await editor.drag(editor.bar(kid), 2 * day);
  await expect
    .poll(() => kaneo.dates(kid))
    .toEqual({ start: "2026-12-18", end: "2026-12-20" });
  await expect
    .poll(() => viewer.span(kid), { timeout: 15_000 })
    .toBe("12/18–12/20");
});
