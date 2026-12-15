// Helpers for tests that drive the whole gantt view in jsdom.
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vite-plus/test";
import { dayFromYmd } from "../shared/day.js";
import { SprintGanttView } from "./sprint-gantt-view.js";
import { installDom } from "./test-dom.js";
import { type Host, PROJECT, renderWithQuery, WORKSPACE } from "./test-host.js";

type Rendered = ReturnType<typeof renderWithQuery>;

// Tuesday 2026-12-15, Tokyo. The timeline then starts on Monday 2026-07-27
// (four months back, from a Monday), 10px a day on the week scale, as long as
// no bar starts before mid-August.
export const NOW = new Date("2026-12-15T03:00:00Z");
export const WEEK_PX = 10;
const WEEK_FROM = dayFromYmd("2026-07-27");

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

type Grab = { x?: number; y?: number; dy?: number; keep?: boolean };

// Press on a shape, move `days` along the week scale (and `dy` down), and
// let go unless `keep` is set.
export function dragBy(el: Element, days: number, grab: Grab = {}) {
  const svg = el.closest("svg");
  if (!svg) throw new Error("not in the timeline");
  const r = el.getBoundingClientRect();
  const x = grab.x ?? r.left + r.width / 2;
  const y = grab.y ?? r.top + r.height / 2;
  const at = (dx: number, dy: number) => ({
    clientX: x + dx,
    clientY: y + dy,
    pointerId: 1,
  });
  const end = at(days * WEEK_PX, grab.dy ?? 0);
  fireEvent.pointerDown(el, { ...at(0, 0), button: 0 });
  fireEvent.pointerMove(svg, end);
  if (!grab.keep) fireEvent.pointerUp(svg, end);
}

// Press on a shape and let go without moving: selects it.
export function select(el: Element) {
  const r = el.getBoundingClientRect();
  const at = { clientX: r.left + 1, clientY: r.top + 1, pointerId: 1 };
  fireEvent.pointerDown(el, { ...at, button: 0 });
  fireEvent.pointerUp(el.closest("svg") as Element, at);
}

export const timeline = (): SVGSVGElement => {
  const svg = document.querySelector<SVGSVGElement>(".ksg-timeline");
  if (!svg) throw new Error("no timeline");
  return svg;
};

// A Sprint saved straight to the server, with tasks put in it.
export async function addSprint(
  host: Host,
  name: string,
  start: string,
  end: string,
  members: string[] = [],
): Promise<string> {
  const P = `/projects/${PROJECT}`;
  const rev = (await host.server.call("owner", "GET", `${P}/plan`)).body.rev;
  const plan = (
    await host.server.call("owner", "POST", `${P}/sprints`, {
      name,
      start,
      end,
      rev,
    })
  ).body;
  const id = plan.sprints.find((s: { name: string }) => s.name === name).id;
  if (members.length > 0) {
    await host.server.call("owner", "PUT", `${P}/arrangement`, {
      rev: plan.rev,
      membership: {
        ...plan.membership,
        ...Object.fromEntries(members.map((taskId) => [taskId, id])),
      },
      rows: plan.rows,
      lanes: plan.lanes,
    });
  }
  return id as string;
}
