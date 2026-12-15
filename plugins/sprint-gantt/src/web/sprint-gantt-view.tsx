import {
  type ProjectViewProps,
  useCurrentUser,
  useOpenTask,
  useT,
} from "@kaneo/plugin-sdk/web";
import { useEffect, useMemo, useRef, useState } from "react";
import { dayFromYmd, partsOf, today, ymdFromDay } from "../shared/day.js";
import type { Version } from "../shared/history.js";
import { type Hide, makeCalendar } from "./calendar.js";
import { personColor, workColor } from "./colors.js";
import { ColorsDialog } from "./colors-dialog.js";
import { CreateDialog, type NewTask } from "./create-dialog.js";
import { outOfBounds, overflowingBoxes } from "./edit.js";
import { HistoryDialog } from "./history-dialog.js";
import {
  describeChanges,
  type RestoreTarget,
  snapshotOf,
  versionTasks,
} from "./history-changes.js";
import { JP_HOLIDAYS } from "./jp-holidays.js";
import { layoutRows } from "./layout.js";
import { LeftColumn } from "./left-column.js";
import { allBars, arrangementOf, buildModel, type Model } from "./model.js";
import { placeNew } from "./place-new.js";
import { pullBack } from "./pull-back.js";
import { buildScale, PX_PER_DAY, rangeFor, type ViewScale } from "./scale.js";
import { SprintDialog } from "./sprint-dialog.js";
import { statusGroupOf } from "./status-group.js";
import { StatusGroupsDialog } from "./status-groups-dialog.js";
import { type Kind, type Look, Timeline } from "./timeline.js";
import { Toolbar } from "./toolbar.js";
import { useColorApi } from "./use-color-api.js";
import { useCreateTask } from "./use-create-task.js";
import { useGanttData } from "./use-gantt-data.js";
import { useHistoryApi, useVersion } from "./use-history-api.js";
import { useLocalSetting } from "./use-local-setting.js";
import { usePlanApi } from "./use-plan-api.js";
import { useTaskWriter } from "./use-task-writer.js";
import { useTimelineEdit } from "./use-timeline-edit.js";

type Dialog =
  | { type: "sprint"; sprintId: string | null }
  | { type: "create" }
  | { type: "history" }
  | { type: "statusGroups" }
  | { type: "colors" }
  | null;

const toggled = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

const span = (b: { start: number; end: number }) => ({
  start: ymdFromDay(b.start),
  end: ymdFromDay(b.end),
});
// Just the dates of a saved task, without its title.
const datesOf = (s: { start: string; end: string }) => ({
  start: s.start,
  end: s.end,
});
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

export function SprintGanttView({ workspaceId, projectId }: ProjectViewProps) {
  const t = useT();
  const openTask = useOpenTask();
  const data = useGanttData(workspaceId, projectId);
  const planApi = usePlanApi(projectId);
  const historyApi = useHistoryApi(projectId);
  const writeTasks = useTaskWriter(projectId);
  const createTask = useCreateTask(projectId);
  const saveColors = useColorApi(workspaceId);

  const user = useCurrentUser();
  const setting = (name: string) =>
    `${user?.id ?? "anonymous"}:${workspaceId}:${name}`;
  const [view, setView] = useLocalSetting<ViewScale>(setting("scale"), "week");
  const [hide, setHide] = useLocalSetting<Hide>(setting("hide"), {
    weekends: true,
    holidays: true,
  });
  const [collapsedList, setCollapsed] = useLocalSetting<string[]>(
    setting("collapsed"),
    [],
  );
  const [dialog, setDialog] = useState<Dialog>(null);
  const [pastId, setPastId] = useState<string | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const past = useVersion(projectId, pastId);

  const now = today();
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
  const pastModel = useMemo(
    () =>
      past.data
        ? buildModel({
            tasks: versionTasks(past.data, data.allTasks, projectId),
            relations: data.relations,
            plan: past.data.plan,
            statusOf,
            workOf,
          })
        : null,
    [past.data, data.allTasks, data.relations, projectId, statusOf, workOf],
  );
  const showingPast = pastId !== null;
  const model = showingPast ? pastModel : live;
  // Only admins change the plan in the gantt (DESIGN.md).
  const editable = data.canAdmin && !showingPast;

  const range = useMemo(
    () => rangeFor(now, model ? [...allBars(model), ...model.frames] : []),
    [now, model],
  );
  const scale = useMemo(
    () => buildScale(range, calendar, view === "day", PX_PER_DAY[view]),
    [range, calendar, view],
  );
  const collapsed = useMemo(() => new Set(collapsedList), [collapsedList]);

  const commit = async (before: Model, after: Model) => {
    const dated = describeChanges(before, after);
    const writes: Promise<boolean>[] = dated.length
      ? [writeTasks("drag", dated)]
      : [];
    for (const frame of after.frames) {
      const old = before.frames.find((f) => f.id === frame.id);
      if (old && (old.start !== frame.start || old.end !== frame.end)) {
        writes.push(
          planApi.updateSprint(frame.id, { name: frame.name, ...span(frame) }),
        );
      }
    }
    const arrangement = arrangementOf(after);
    if (!same(arrangementOf(before), arrangement))
      writes.push(planApi.setArrangement(arrangement));
    edit.settle((await Promise.all(writes)).every(Boolean));
  };
  const edit = useTimelineEdit({
    model,
    scale,
    calendar,
    canEdit: editable,
    collapsed,
    layoutOf: (m, laneOf) =>
      layoutRows(m, collapsed, { row: editable, laneOf }),
    onOpen: openTask,
    onCommit: (before, after) => void commit(before, after),
  });

  const shown = edit.draft ?? model;
  const layout = useMemo(
    () =>
      shown
        ? layoutRows(shown, collapsed, { row: editable, laneOf: edit.laneOf })
        : null,
    [shown, collapsed, editable, edit.laneOf],
  );
  const flagged = useMemo(
    () => (shown ? outOfBounds(shown) : new Set<string>()),
    [shown],
  );
  const flaggedShapes = useMemo(
    () => new Set([...flagged, ...(shown ? overflowingBoxes(shown) : [])]),
    [flagged, shown],
  );

  // Today in the middle when the gantt opens, or when the scale or the hidden
  // days change, since both move every day along the timeline.
  const ready = Boolean(layout) && !data.isLoading;
  const scrollTo = (delta: number | null) => {
    const el = canvas.current;
    if (!el) return;
    if (delta === null) el.scrollLeft = scale.x(now) - el.clientWidth / 2;
    else
      el.scrollBy({ left: delta * el.clientWidth * 0.8, behavior: "smooth" });
  };
  const centerOn = useRef(scrollTo);
  centerOn.current = scrollTo;
  useEffect(() => {
    if (ready) centerOn.current(null);
  }, [ready, view, hide.weekends, hide.holidays]);

  // One snapshot a day, sent by whichever editor opens the gantt first.
  const snapshotSent = useRef(false);
  useEffect(() => {
    if (!live || !data.canEdit || data.isLoading || snapshotSent.current)
      return;
    snapshotSent.current = true;
    void historyApi.saveDaily(snapshotOf(live)).catch(() => undefined);
  }, [live, data.canEdit, data.isLoading, historyApi]);

  // Today's dates of every dated task, to compare versions against.
  const current = useMemo(() => (live ? snapshotOf(live) : {}), [live]);

  // Tasks of the version shown whose dates differ from today's. Tasks deleted
  // since then cannot be put back.
  const changed = useMemo(() => {
    const targets = new Map<string, RestoreTarget>();
    for (const [id, saved] of Object.entries(past.data?.tasks ?? {})) {
      const now = current[id];
      if (now && (now.start !== saved.start || now.end !== saved.end)) {
        targets.set(id, { id, title: saved.title, to: datesOf(saved) });
      }
    }
    return targets;
  }, [past.data, current]);

  const kindOf = (taskId: string): Kind => {
    const kind = data.kinds.get(taskId);
    return kind === "テーマ"
      ? "theme"
      : kind === "一時タスク"
        ? "adhoc"
        : "other";
  };
  const workColors = data.plan?.workColors ?? {};
  const look: Look = {
    workdays: (bar) => calendar.workdays(bar.start, bar.end),
    fill: (bar) => workColor(bar.work, data.work.options, workColors),
    owner: (bar) =>
      bar.assigneeId ? personColor(bar.assigneeId, data.colors) : null,
    kind: kindOf,
  };
  const titleOf = (taskId: string, saved: string) =>
    data.allTasks.find((x) => x.id === taskId)?.title ?? (saved || "—");
  const nameOf = (userId: string | null) =>
    userId ? (data.members.get(userId) ?? "") : "";

  const restore = (targets: RestoreTarget[]) => {
    const changes = targets.flatMap(({ id, title, to }) => {
      const from = current[id];
      return from && (from.start !== to.start || from.end !== to.end)
        ? [{ id, title, from: datesOf(from), to }]
        : [];
    });
    return writeTasks("restore", changes);
  };
  const restoreAll = (version: Version) => async () => {
    await restore(
      Object.entries(version.tasks).map(([id, s]) => ({
        id,
        title: s.title,
        to: datesOf(s),
      })),
    );
    if (await planApi.restorePlan(version.id)) setPastId(null);
  };

  const create = async (model: Model, task: NewTask) => {
    const place = placeNew(model, task.where, task.workdays, now, calendar);
    const parentKind =
      task.where.kind === "kid" ? data.kinds.get(task.where.parentId) : null;
    return createTask({
      title: task.title,
      start: place.start,
      end: place.end,
      where: task.where,
      slot: place.slot,
      status:
        data.columns.find((c) => !c.isFinal)?.slug ??
        data.columns[0]?.slug ??
        "to-do",
      assigneeId: task.assigneeId,
      fields: [
        { fieldId: data.kindFieldId, value: parentKind },
        { fieldId: data.work.fieldId, value: task.work },
      ],
    });
  };

  if (data.error)
    return <p className="ksg-view ksg-muted">{t("error.load")}</p>;

  const sprintOf = (id: string | null) =>
    data.plan?.sprints.find((s) => s.id === id) ?? null;
  const editing = dialog?.type === "sprint" ? sprintOf(dialog.sprintId) : null;
  const newSprint = () => {
    const monday = now - ((partsOf(now).weekday + 6) % 7);
    return {
      name: "",
      start: ymdFromDay(monday),
      end: ymdFromDay(monday + 27),
    };
  };
  const running =
    live?.frames.find((f) => f.start <= now && now <= f.end) ??
    live?.frames[0] ??
    null;

  return (
    <section className="ksg-view">
      <Toolbar
        view={view}
        onView={setView}
        hide={hide}
        onHide={setHide}
        onScroll={scrollTo}
        onAddTask={editable ? () => setDialog({ type: "create" }) : null}
        onAddSprint={
          editable ? () => setDialog({ type: "sprint", sprintId: null }) : null
        }
        outOfBounds={flagged.size}
        onPullBack={
          editable && live
            ? () =>
                void writeTasks(
                  "pullBack",
                  describeChanges(live, pullBack(live)),
                )
            : null
        }
        onHistory={() => setDialog({ type: "history" })}
        onStatusGroups={
          editable ? () => setDialog({ type: "statusGroups" }) : null
        }
        onColors={() => setDialog({ type: "colors" })}
        past={
          showingPast
            ? {
                name:
                  past.data?.name ?? past.data?.id.replace("daily-", "") ?? "…",
                onRestoreAll:
                  data.canAdmin && past.data ? restoreAll(past.data) : null,
                onLeave: () => setPastId(null),
              }
            : null
        }
        t={t}
      />
      {layout && shown && !data.isLoading && (
        <div className="ksg-body">
          <LeftColumn
            layout={layout}
            workdays={look.workdays}
            onToggleSprint={(id) => setCollapsed(toggled(collapsedList, id))}
            onOpenTask={openTask}
            onEditSprint={
              editable
                ? (id) => setDialog({ type: "sprint", sprintId: id })
                : null
            }
            restorable={new Set(data.canAdmin ? [...changed.keys()] : [])}
            onRestore={(ids) =>
              void restore(
                ids.map((id) => changed.get(id)).filter((c) => c !== undefined),
              )
            }
            t={t}
          />
          <div className="ksg-canvas" ref={canvas}>
            <Timeline
              layout={layout}
              scale={scale}
              view={view}
              calendar={calendar}
              today={now}
              look={look}
              flagged={flaggedShapes}
              hitId={edit.hitId}
              selectedId={edit.selectedId}
              editable={editable}
              label={t("view.title")}
              handlers={edit.handlers}
            />
          </div>
        </div>
      )}
      {dialog?.type === "create" && live && (
        <CreateDialog
          model={live}
          workOptions={data.work.options}
          members={data.members}
          sprintId={running?.id ?? null}
          onCreate={(task) => create(live, task)}
          onClose={() => setDialog(null)}
          t={t}
        />
      )}
      {dialog?.type === "sprint" && (
        <SprintDialog
          sprint={editing ?? newSprint()}
          onSave={(fields) =>
            editing
              ? planApi.updateSprint(editing.id, fields)
              : planApi.addSprint(fields)
          }
          onDelete={editing ? () => planApi.removeSprint(editing.id) : null}
          onClose={() => setDialog(null)}
          t={t}
        />
      )}
      {dialog?.type === "statusGroups" && data.plan && (
        <StatusGroupsDialog
          columns={data.columns}
          groups={data.plan.statusGroups}
          onSave={planApi.setStatusGroups}
          onClose={() => setDialog(null)}
          t={t}
        />
      )}
      {dialog?.type === "colors" && (
        <ColorsDialog
          workOptions={data.work.options}
          workColors={workColors}
          members={data.members}
          people={data.colors}
          userId={user?.id ?? null}
          canAdmin={data.canAdmin}
          onSaveWork={planApi.setWorkColors}
          onSavePeople={saveColors}
          onClose={() => setDialog(null)}
          t={t}
        />
      )}
      {dialog?.type === "history" && (
        <HistoryDialog
          projectId={projectId}
          canEdit={data.canAdmin}
          titleOf={titleOf}
          nameOf={nameOf}
          onView={(id) => {
            setPastId(id);
            setDialog(null);
          }}
          onSaveVersion={
            data.canAdmin && live
              ? (name) => historyApi.saveNamed(name, snapshotOf(live))
              : null
          }
          onRestoreChange={(target) => void restore([target])}
          onClose={() => setDialog(null)}
          t={t}
        />
      )}
    </section>
  );
}
