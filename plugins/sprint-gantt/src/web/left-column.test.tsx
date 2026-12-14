// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { addSprint, openGantt, setupGanttTests } from "./test-gantt.js";
import { fakeHost, type Host, PROJECT, task } from "./test-host.js";

setupGanttTests();

const P = `/projects/${PROJECT}`;
const plan = async (host: Host) =>
  (await host.server.call("viewer", "GET", `${P}/plan`)).body;
const grip = (title: string) =>
  screen.getByRole("button", { name: `Move ${title}` });
// Top and height of a row, in the left column's own coordinates.
const rowOf = (title: string) => {
  const row = grip(title).parentElement as HTMLElement;
  return { top: Number.parseFloat(row.style.top), h: row.offsetHeight || 40 };
};
const titles = () =>
  [...document.querySelectorAll(".ksg-left-item .ksg-link")].map(
    (el) => el.textContent,
  );

function moveRow(title: string, y: number) {
  const handle = grip(title);
  fireEvent.pointerDown(handle, { pointerId: 1, clientY: 0 });
  fireEvent.pointerMove(handle, { pointerId: 1, clientY: y });
  const line = document.querySelector<HTMLElement>(".ksg-drop-line");
  fireEvent.pointerUp(handle, { pointerId: 1, clientY: y });
  return line?.style.top ?? null;
}

describe("moving rows by their handle", () => {
  it("puts a row into a Sprint where it is dropped", async () => {
    const host = fakeHost({
      tasks: [
        task("a", "2026-12-14", "2026-12-18"),
        task("b", "2026-12-15", "2026-12-16"),
      ],
    });
    const id = await addSprint(host, "S", "2026-12-14", "2027-01-08", ["a"]);
    await openGantt("a");
    const a = rowOf("a");
    // The lower half of "a": after it, and the marker under it.
    expect(moveRow("b", a.top + 30)).toBe(`${a.top + 40}px`);
    await waitFor(async () =>
      expect((await plan(host)).membership).toEqual({ a: id, b: id }),
    );
    expect((await plan(host)).order).toEqual(["a", "b"]);
    await waitFor(() => expect(titles()).toEqual(["a", "b"]));
  });

  it("takes a row out of its Sprint over the divider", async () => {
    const host = fakeHost({
      tasks: [
        task("a", "2026-12-14", "2026-12-18"),
        task("b", "2026-12-15", "2026-12-16"),
      ],
    });
    await addSprint(host, "S", "2026-12-14", "2027-01-08", ["a"]);
    await openGantt("a");
    const divider = document.querySelector(".ksg-left-divider") as HTMLElement;
    moveRow("a", Number.parseFloat(divider.style.top) + 2);
    await waitFor(async () =>
      expect((await plan(host)).membership).toEqual({}),
    );
  });

  it("reorders rows outside Sprints", async () => {
    const host = fakeHost({
      tasks: [
        task("b", "2026-12-14", "2026-12-18"),
        task("c", "2026-12-15", "2026-12-16"),
      ],
    });
    await openGantt("b");
    expect(titles()).toEqual(["b", "c"]);
    moveRow("c", rowOf("b").top + 2);
    await waitFor(async () =>
      expect((await plan(host)).order).toEqual(["c", "b"]),
    );
    await waitFor(() => expect(titles()).toEqual(["c", "b"]));
  });

  it("changes nothing when a row is dropped where it was, let go early or cancelled", async () => {
    const host = fakeHost({
      tasks: [
        task("b", "2026-12-14", "2026-12-18"),
        task("c", "2026-12-15", "2026-12-16"),
      ],
    });
    await openGantt("b");
    // Moving over the column without holding a grip does nothing.
    fireEvent.pointerMove(grip("b"), { pointerId: 1, clientY: 100 });
    expect(document.querySelector(".ksg-drop-line")).toBeNull();
    moveRow("b", rowOf("b").top + 2);

    const handle = grip("c");
    fireEvent.pointerDown(handle, { pointerId: 1 });
    fireEvent.pointerMove(grip("b"), { pointerId: 1, clientY: 5 });
    expect(document.querySelector(".ksg-dragging")?.textContent).toBe("c");
    fireEvent.pointerUp(handle, { pointerId: 1 });

    fireEvent.pointerDown(handle, { pointerId: 1 });
    fireEvent.pointerMove(handle, {
      pointerId: 1,
      clientY: rowOf("b").top + 2,
    });
    fireEvent.pointerCancel(handle, { pointerId: 1 });
    expect(document.querySelector(".ksg-drop-line")).toBeNull();
    fireEvent.pointerUp(handle, { pointerId: 1 });

    expect((await plan(host)).rev).toBe(0);
  });
});
