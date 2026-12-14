// Helpers for tests that drive the whole gantt view in jsdom.
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vite-plus/test";
import { dayFromYmd } from "../shared/day.js";
import { SprintGanttView } from "./sprint-gantt-view.js";
import { installDom } from "./test-dom.js";
import { type Host, PROJECT, renderWithQuery, WORKSPACE } from "./test-host.js";

type Rendered = ReturnType<typeof renderWithQuery>;

// Tuesday 2026-12-15, Tokyo. The week scale then shows 11/30 to 3/21 over
// 1000px (a 1280px view less the 280px left column).
export const NOW = new Date("2026-12-15T03:00:00Z");
export const WEEK_PX = 1000 / 112;
const WEEK_FROM = dayFromYmd("2026-11-30");

// Left edge of a day on the week scale.
export const dayX = (ymd: string): number =>
  (dayFromYmd(ymd) - WEEK_FROM) * WEEK_PX;

export function setupGanttTests() {
  beforeEach(() => {
    installDom();
    window.localStorage.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });
}

export const renderGantt = (): Rendered =>
  renderWithQuery(
    <SprintGanttView workspaceId={WORKSPACE} projectId={PROJECT} />,
  );

// Renders the view and waits until a row (or Sprint) with this name shows.
export async function openGantt(firstRow: string): Promise<Rendered> {
  const view = renderGantt();
  await screen.findAllByRole("button", { name: firstRow });
  return view;
}

export function shape(hit: string, id: string): SVGElement {
  const el = document.querySelector<SVGElement>(
    `[data-hit="${hit}"][data-id="${id}"]`,
  );
  if (!el) throw new Error(`no ${hit} ${id}`);
  return el;
}

type Grab = { x?: number; y?: number };

// Press on a shape, move `days` along the week scale, and let go.
export function dragBy(el: Element, days: number, grab: Grab = {}) {
  const svg = el.closest("svg");
  if (!svg) throw new Error("not in the timeline");
  const r = el.getBoundingClientRect();
  const x = grab.x ?? r.left + r.width / 2;
  const y = grab.y ?? r.top + r.height / 2;
  const at = (dx: number) => ({ clientX: x + dx, clientY: y, pointerId: 1 });
  fireEvent.pointerDown(el, { ...at(0), button: 0 });
  fireEvent.pointerMove(svg, at(days * WEEK_PX));
  fireEvent.pointerUp(svg, at(days * WEEK_PX));
}

// A Sprint saved straight to the server, with tasks put in it.
export async function addSprint(
  host: Host,
  name: string,
  start: string,
  end: string,
  members: string[] = [],
): Promise<string> {
  const P = `/projects/${PROJECT}`;
  const rev = (await host.server.call("member", "GET", `${P}/plan`)).body.rev;
  const plan = (
    await host.server.call("member", "POST", `${P}/sprints`, {
      name,
      start,
      end,
      rev,
    })
  ).body;
  const id = plan.sprints.find((s: { name: string }) => s.name === name).id;
  let next = plan.rev;
  for (const taskId of members) {
    next = (
      await host.server.call("member", "PUT", `${P}/membership/${taskId}`, {
        rev: next,
        sprintId: id,
      })
    ).body.rev;
  }
  return id as string;
}
