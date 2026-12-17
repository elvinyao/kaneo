import { useMemo } from "react";
import { dayFromYmd } from "../shared/day.js";
import { type Hide, makeCalendar } from "./calendar.js";
import { versionRelations, versionTasks } from "./history-changes.js";
import { JP_HOLIDAYS } from "./jp-holidays.js";
import { allBars, buildModel } from "./model.js";
import { buildScale, PX_PER_DAY, rangeFor, type ViewScale } from "./scale.js";
import { statusGroupOf } from "./status-group.js";
import type { GanttData } from "./use-gantt-data.js";
import { useVersion, useVersions } from "./use-history-api.js";

type Options = {
  data: GanttData;
  projectId: string;
  // The saved version shown instead of today's plan, if any.
  pastId: string | null;
  hide: Hide;
  view: ViewScale;
  now: number;
};

// The plans the gantt can draw (today's, every task's, a saved version's),
// the one drawn now, and the calendar and scale it is drawn on.
export function useGanttModels({
  data,
  projectId,
  pastId,
  hide,
  view,
  now,
}: Options) {
  const past = useVersion(projectId, pastId);

  const calendar = useMemo(() => {
    const holidays = new Map<number, string>(
      JP_HOLIDAYS.map(([d, name]) => [dayFromYmd(d), name]),
    );
    for (const h of [...data.holidays.statutory, ...data.holidays.company]) {
      holidays.set(dayFromYmd(h.date), h.name);
    }
    return makeCalendar(holidays, hide);
  }, [data.holidays, hide]);

  const statusOf = useMemo(
    () => statusGroupOf(data.columns, data.plan?.statusGroups ?? {}),
    [data.columns, data.plan?.statusGroups],
  );
  const workOf = useMemo(() => {
    const works = data.works;
    return (taskId: string) => works.get(taskId) ?? null;
  }, [data.works]);
  const live = useMemo(
    () =>
      data.plan
        ? buildModel({
            tasks: data.tasks,
            relations: data.relations,
            plan: data.plan,
            statusOf,
            workOf,
          })
        : null,
    [data.tasks, data.relations, data.plan, statusOf, workOf],
  );
  // Kaneo's filters change only what is drawn: snapshots, versions and
  // restores take every task.
  const whole = useMemo(
    () =>
      data.plan
        ? buildModel({
            tasks: data.allTasks,
            relations: data.relations,
            plan: data.plan,
            statusOf,
            workOf,
          })
        : null,
    [data.allTasks, data.relations, data.plan, statusOf, workOf],
  );
  // Every task Kaneo has, drawn or not; a saved place of any other goes.
  const known = useMemo(
    () => new Set(data.allTasks.map((x) => x.id)),
    [data.allTasks],
  );
  const pastModel = useMemo(
    () =>
      past.data
        ? buildModel({
            tasks: versionTasks(past.data, data.allTasks, projectId),
            relations: versionRelations(past.data, data.relations),
            plan: past.data.plan,
            statusOf,
            workOf,
          })
        : null,
    [past.data, data.allTasks, data.relations, projectId, statusOf, workOf],
  );
  const versions = useVersions(projectId, Boolean(live));
  const showingPast = pastId !== null;
  const model = showingPast ? pastModel : live;

  const range = useMemo(
    () => rangeFor(now, model ? [...allBars(model), ...model.frames] : []),
    [now, model],
  );
  const scale = useMemo(
    () => buildScale(range, calendar, view === "day", PX_PER_DAY[view]),
    [range, calendar, view],
  );

  return {
    past,
    calendar,
    live,
    whole,
    known,
    versions,
    showingPast,
    model,
    scale,
  };
}
