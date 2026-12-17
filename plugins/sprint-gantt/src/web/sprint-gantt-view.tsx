import {
  type ProjectViewProps,
  useCurrentUser,
  useOpenTask,
  useT,
  useToast,
} from "@kaneo/plugin-sdk/web";
import { useEffect, useMemo, useRef, useState } from "react";
import { dayFromYmd, partsOf, today, ymdFromDay } from "../shared/day.js";
import type {
  ArchiveChange,
  ParentChange,
  Version,
} from "../shared/history.js";
import { type Hide, makeCalendar } from "./calendar.js";
import { personColor, workColor } from "./colors.js";
import { ColorsDialog } from "./colors-dialog.js";
import { CreateBar, type NewTask } from "./create-bar.js";
import {
  locate,
  outOfBounds,
  overflowingBoxes,
  placeOf,
  type Target,
} from "./edit.js";
import { HistoryDialog } from "./history-dialog.js";
import type { NotDrawn } from "./history-entry.js";
import {
  describeChanges,
  describeParents,
  type RestoreTarget,
  snapshotOf,
  versionParentChanges,
  versionRelations,
  versionTasks,
} from "./history-changes.js";
import { JP_HOLIDAYS } from "./jp-holidays.js";
import { keepKids } from "./keep-kids.js";
import { layoutRows } from "./layout.js";
import { LEFT_WIDTH, LeftColumn } from "./left-column.js";
import { mergeArrangement } from "./merge-arrangement.js";
import {
  allBars,
  allItems,
  arrangementOf,
  buildModel,
  type Model,
  parentsOf,
} from "./model.js";
import { placeNew } from "./place-new.js";
import { pullBack } from "./pull-back.js";
import { buildScale, PX_PER_DAY, rangeFor, type ViewScale } from "./scale.js";
import { SprintDialog } from "./sprint-dialog.js";
import { statusGroupOf } from "./status-group.js";
import { StatusGroupsDialog } from "./status-groups-dialog.js";
import { type Kind, type Look, Timeline } from "./timeline.js";
import { Toolbar } from "./toolbar.js";
import { useArchiveTask } from "./use-archive-task.js";
import { useColorApi } from "./use-color-api.js";
import { useCreateTask } from "./use-create-task.js";
import { useGanttData } from "./use-gantt-data.js";
import { useHistoryApi, useVersion, useVersions } from "./use-history-api.js";
import { useLocalSetting } from "./use-local-setting.js";
import { useParentWriter } from "./use-parent-writer.js";
import { usePlanApi } from "./use-plan-api.js";
import { useTaskWriter } from "./use-task-writer.js";
import { useTimelineEdit } from "./use-timeline-edit.js";

type Dialog =
  | { type: "sprint"; sprintId: string | null }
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
  const toast = useToast();
  const openTask = useOpenTask();
  const data = useGanttData(workspaceId, projectId);
  const planApi = usePlanApi(projectId);
  const historyApi = useHistoryApi(projectId);
  const writeTasks = useTaskWriter(projectId);
  const writeParents = useParentWriter(projectId);
  const createTask = useCreateTask(projectId);
  const archiver = useArchiveTask(projectId);
  const saveColors = useColorApi(workspaceId);

  const user = useCurrentUser();
  const setting = (name: string) =>
    `${user?.id ?? "anonymous"}:${workspaceId}:${name}`;
  const [view, setView] = useLocalSetting<ViewScale>(setting("scale"), "week");
  const [hide, setHide] = useLocalSetting<Hide>(setting("hide"), {
    weekends: true,
    holidays: true,
  });
  // Folded Sprints, and tasks whose sub-tasks the left column hides (both start open).
  const [collapsedList, setCollapsed] = useLocalSetting<string[]>(
    setting("collapsed"),
    [],
  );
  const [leftWidth, setLeftWidth] = useLocalSetting<number>(
    setting("leftWidth"),
    LEFT_WIDTH.initial,
  );
  const [dialog, setDialog] = useState<Dialog>(null);
  const [pastId, setPastId] = useState<string | null>(null);
  const [confirmArchive, setConfirmArchive] = useState<string | null>(null);
  // The task just archived, offered back until something else is selected.
  const [archived, setArchived] = useState<ArchiveChange | null>(null);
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
  const versionList = versions.data ?? [];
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

  const commit = async (before: Model, after: Model, target: Target) => {
    const dated = describeChanges(before, after);
    const writes: Promise<boolean>[] = dated.length
      ? [writeTasks("drag", dated)]
      : [];
    const moved = describeParents(before, after);
    if (moved.length) writes.push(moveParents(moved));
    // The task moved to another row, lane or Sprint, named in history so it
    // can be put back; a parent change already says where it went.
    const from = placeOf(before, target.id);
    const to = placeOf(after, target.id);
    if (from && to && !same(from, to) && !moved.some((m) => m.id === target.id))
      void historyApi
        .logChange("move", {
          moved: [{ id: target.id, title: titleOf(target.id, ""), from, to }],
        })
        .catch(() => toast.error(t("error.history")));
    for (const frame of after.frames) {
      const old = before.frames.find((f) => f.id === frame.id);
      if (old && (old.start !== frame.start || old.end !== frame.end)) {
        writes.push(
          planApi.updateSprint(frame.id, { name: frame.name, ...span(frame) }),
        );
      }
    }
    const was = arrangementOf(before);
    const arrangement = arrangementOf(after);
    if (!same(was, arrangement))
      writes.push(
        planApi.setArrangement((saved) =>
          mergeArrangement(saved, was, arrangement, known),
        ),
      );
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
    onCommit: (before, after, target) => void commit(before, after, target),
  });

  // A second click archives only while the same task stays selected.
  useEffect(() => setConfirmArchive(null), [edit.selectedId]);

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
    if (!whole || !data.canEdit || data.isLoading || snapshotSent.current)
      return;
    snapshotSent.current = true;
    void historyApi
      .saveDaily(snapshotOf(whole), Object.fromEntries(parentsOf(whole)))
      .catch(() => undefined);
  }, [whole, data.canEdit, data.isLoading, historyApi]);

  // Today's dates of every dated task, to compare versions against.
  const current = useMemo(() => (whole ? snapshotOf(whole) : {}), [whole]);
  const wholeItems = useMemo(() => (whole ? allItems(whole) : []), [whole]);
  const wholeParents = useMemo(
    () => (whole ? parentsOf(whole) : new Map<string, string>()),
    [whole],
  );
  // Tasks on the gantt now; a move of any other cannot be put back here.
  const drawnIds = useMemo(
    () => new Set(live ? allBars(live).map((b) => b.id) : []),
    [live],
  );
  // Why a task Kaneo has is not drawn: its filters, or no dates to draw.
  const notDrawn = (id: string): NotDrawn | null => {
    if (drawnIds.has(id)) return null;
    const task = data.allTasks.find((x) => x.id === id);
    return task?.startDate || task?.dueDate ? "filtered" : "undated";
  };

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

  const moveParents = (changes: ParentChange[]) =>
    writeParents(changes, {
      relations: data.relations,
      kindFieldId: data.kindFieldId,
      kinds: data.kinds,
    });
  // Puts a task back under the parent it had before a logged move, keeping two
  // task levels and no cycle (a task with sub-tasks stays on top).
  const restoreParent = (change: ParentChange) => {
    const now = wholeParents.get(change.id);
    const to = change.from;
    if (now === to?.id) return;
    if (
      to &&
      (to.id === change.id ||
        !wholeItems.some((i) => i.id === to.id) ||
        [...wholeParents.values()].includes(change.id))
    )
      return;
    void moveParents([
      {
        id: change.id,
        title: change.title,
        from: now ? { id: now, title: titleOf(now, "") } : null,
        to,
      },
    ]);
  };

  const restore = (targets: RestoreTarget[]) => {
    const changes = targets.flatMap(({ id, title, to }) => {
      const from = current[id];
      return from && (from.start !== to.start || from.end !== to.end)
        ? [{ id, title, from: datesOf(from), to }]
        : [];
    });
    return writeTasks("restore", changes);
  };
  // Saves today's plan as a version first, so the restore can be undone.
  const restoreAll = (version: Version, currentWhole: Model) => async () => {
    try {
      await historyApi.saveNamed(
        t("history.beforeRestore", {
          name: version.name ?? version.id.replace("daily-", ""),
        }),
        snapshotOf(currentWhole),
        Object.fromEntries(parentsOf(currentWhole)),
      );
    } catch {
      toast.error(t("error.save"));
      return;
    }
    await restore(
      Object.entries(version.tasks).map(([id, s]) => ({
        id,
        title: s.title,
        to: datesOf(s),
      })),
    );
    const parentMoves = versionParentChanges(version, currentWhole);
    if (parentMoves.length) await moveParents(parentMoves);
    if (await planApi.restorePlan(version.id)) setPastId(null);
  };

  const create = async (model: Model, task: NewTask) => {
    const place = placeNew(model, task.where, task.workdays, now, calendar);
    const taskKind =
      task.where.kind === "kid"
        ? data.kinds.get(task.where.parentId)
        : task.kind;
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
        { fieldId: data.kindFieldId, value: taskKind },
        { fieldId: data.work.fieldId, value: task.work },
      ],
      shown: arrangementOf(model),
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
  const saveVersion = whole
    ? (name: string) =>
        historyApi.saveNamed(
          name,
          snapshotOf(whole),
          Object.fromEntries(parentsOf(whole)),
        )
    : null;
  const selected =
    editable && live && edit.selectedId
      ? locate(live, { kind: "item", id: edit.selectedId })
      : null;
  const selectedBar =
    selected?.kind === "item"
      ? selected.item
      : selected?.kind === "kid"
        ? selected.kid
        : null;
  const selectedKids =
    selected?.kind === "item" ? selected.item.kids.length : 0;
  const activeLive = editable && !data.isLoading ? live : null;
  // Members and viewers see the plan but cannot change it here.
  const viewOnly = !data.canAdmin && !data.isLoading && Boolean(live);
  const confirmingArchive = confirmArchive === edit.selectedId;
  const archive = async (id: string, title: string) => {
    // Only a task on the gantt can be selected, so Kaneo has it.
    const { status } = data.allTasks.find((x) => x.id === id) as {
      status: string;
    };
    const change = { id, title, status };
    const kept = keepKids(live as Model, id);
    const ok =
      (!kept ||
        (await planApi.setArrangement((saved) =>
          mergeArrangement(saved, arrangementOf(live as Model), kept, known),
        ))) &&
      (await archiver.archive(change));
    setConfirmArchive(null);
    if (!ok) return;
    edit.clearSelection();
    setArchived(change);
  };
  const unarchive = (change: ArchiveChange) =>
    void archiver.unarchive(change).then((ok) => {
      if (ok) setArchived(null);
    });
  // Whether a task is on the gantt now; archived or deleted ones are not.
  const present = (id: string) => data.allTasks.some((x) => x.id === id);

  return (
    <section className="ksg-view">
      <Toolbar
        view={view}
        onView={setView}
        hide={hide}
        onHide={setHide}
        onScroll={scrollTo}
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
        versions={versionList}
        versionId={pastId}
        onSelectVersion={setPastId}
        onSaveVersion={editable ? saveVersion : null}
        onHistory={() => {
          void versions.refetch();
          setDialog({ type: "history" });
        }}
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
                  data.canAdmin && past.data && whole
                    ? restoreAll(past.data, whole)
                    : null,
                changes:
                  past.data && whole
                    ? new Set([
                        ...changed.keys(),
                        ...versionParentChanges(past.data, whole).map(
                          (c) => c.id,
                        ),
                      ]).size
                    : 0,
                onLeave: () => setPastId(null),
              }
            : null
        }
        t={t}
      />
      {activeLive && (
        <CreateBar
          model={activeLive}
          kindOptions={data.kindOptions}
          workOptions={data.work.options}
          members={data.members}
          sprintId={running?.id ?? null}
          selectedId={edit.selectedId}
          onCreate={(task) => create(activeLive, task)}
          t={t}
        />
      )}
      {(data.work.options.length > 0 || activeLive || viewOnly) && (
        <div className="ksg-subbar">
          {data.work.options.length > 0 && (
            <div className="ksg-legend">
              {data.work.options.map((option) => (
                <span key={option}>
                  <i
                    style={{
                      background: workColor(
                        option,
                        data.work.options,
                        workColors,
                      ),
                    }}
                  />
                  {option}
                </span>
              ))}
              <span>{t("colors.ownerLine")}</span>
            </div>
          )}
          <span className="ksg-spacer" />
          {viewOnly && (
            <span className="ksg-muted ksg-view-only">
              {t("view.readOnly")}
            </span>
          )}
          {archived && !selected && (
            <span className="ksg-row ksg-archived">
              <span className="ksg-muted ksg-truncate">
                {t("archive.done", { name: archived.title })}
              </span>
              <button
                type="button"
                className="ksg-button"
                onClick={() => unarchive(archived)}
              >
                {t("archive.undo")}
              </button>
            </span>
          )}
          {selectedBar && (
            <button
              type="button"
              className={`ksg-button${confirmingArchive ? " ksg-button--danger" : ""}`}
              onClick={() => {
                if (!confirmingArchive) {
                  setConfirmArchive(selectedBar.id);
                  return;
                }
                void archive(selectedBar.id, selectedBar.title);
              }}
            >
              {confirmingArchive
                ? t(
                    selectedKids > 0
                      ? "archive.confirmWithKids"
                      : "archive.confirm",
                    { name: selectedBar.title, count: selectedKids },
                  )
                : t("archive.selected")}
            </button>
          )}
        </div>
      )}
      {layout && shown && !data.isLoading && (
        <div className="ksg-body">
          <LeftColumn
            layout={layout}
            width={leftWidth}
            onResize={setLeftWidth}
            movingId={edit.movingId}
            workdays={look.workdays}
            collapsed={collapsed}
            onToggle={(id) => setCollapsed(toggled(collapsedList, id))}
            onMove={editable ? edit.moveTo : null}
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
              movingId={edit.movingId}
              editable={editable}
              label={t("view.title")}
              weekdays={t("weekdays").split(",")}
              handlers={edit.handlers}
            />
          </div>
        </div>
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
          versions={versionList}
          canEdit={data.canAdmin}
          present={present}
          notDrawn={notDrawn}
          titleOf={titleOf}
          sprintName={(id) => sprintOf(id)?.name ?? "—"}
          nameOf={nameOf}
          onView={(id) => {
            setPastId(id);
            setDialog(null);
          }}
          onSaveVersion={data.canAdmin ? saveVersion : null}
          onRestoreChange={(target) => void restore([target])}
          onRestoreParent={restoreParent}
          // The entry offers this only for a task on the gantt now.
          onRestoreMove={(change) => {
            const at = locate(live as Model, { kind: "item", id: change.id });
            edit.moveTo(
              { kind: at?.kind === "kid" ? "kid" : "item", id: change.id },
              change.from,
            );
          }}
          onUnarchive={unarchive}
          onClose={() => setDialog(null)}
          t={t}
        />
      )}
    </section>
  );
}
