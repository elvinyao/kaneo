import {
  type ProjectViewProps,
  useCurrentUser,
  useOpenTask,
  useT,
} from "@kaneo/plugin-sdk/web";
import { useEffect, useMemo, useRef, useState } from "react";
import { dayFromYmd, partsOf, today, ymdFromDay } from "../shared/day.js";
import type { TaskChange } from "../shared/history.js";
import { makeCalendar } from "./calendar.js";
import { outOfBounds, overflowingBoxes } from "./drag-rules.js";
import { HistoryDialog } from "./history-dialog.js";
import {
  describeChanges,
  snapshotOf,
  versionTasks,
} from "./history-changes.js";
import { JP_HOLIDAYS } from "./jp-holidays.js";
import { layoutRows } from "./layout.js";
import { LeftColumn } from "./left-column.js";
import { buildModel, type Model } from "./model.js";
import { placeRow } from "./place-row.js";
import { pullBack } from "./pull-back.js";
import { rowGroups } from "./row-drop.js";
import { buildScale, rangeFor, type ViewScale } from "./scale.js";
import { SprintDialog } from "./sprint-dialog.js";
import { statusGroupOf } from "./status-group.js";
import { StatusGroupsDialog } from "./status-groups-dialog.js";
import { type Kind, Timeline } from "./timeline.js";
import { Toolbar } from "./toolbar.js";
import { useCreateTask } from "./use-create-task.js";
import { useGanttData } from "./use-gantt-data.js";
import { useHistoryApi, useVersion } from "./use-history-api.js";
import { useLocalSetting } from "./use-local-setting.js";
import { usePlanApi } from "./use-plan-api.js";
import { useTaskWriter } from "./use-task-writer.js";
import { type CreateWhere, useTimelineDrag } from "./use-timeline-drag.js";
import { useWidth } from "./use-width.js";

const LEFT_WIDTH = 280;

type Dialog =
  | { type: "sprint"; sprintId: string | null }
  | { type: "history" }
  | { type: "statusGroups" }
  | null;

const toggled = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

const span = (b: { start: number; end: number }) => ({
  start: ymdFromDay(b.start),
  end: ymdFromDay(b.end),
});

function findBar(model: Model, id: string) {
  for (const item of [
    ...model.frames.flatMap((f) => f.items),
    ...model.loose,
  ]) {
    if (item.id === id) return item;
    const kid = item.kids.find((k) => k.id === id);
    if (kid) return kid;
  }
  return null;
}

export function SprintGanttView({ workspaceId, projectId }: ProjectViewProps) {
  const t = useT();
  const openTask = useOpenTask();
  const data = useGanttData(workspaceId, projectId);
  const planApi = usePlanApi(projectId);
  const historyApi = useHistoryApi(projectId);
  const writeTasks = useTaskWriter(projectId);
  const createTask = useCreateTask(projectId);

  const userId = useCurrentUser()?.id ?? "anonymous";
  const setting = (name: string) => `${userId}:${workspaceId}:${name}`;
  const [view, setView] = useLocalSetting<ViewScale>(setting("scale"), "week");
  const [hideOff, setHideOff] = useLocalSetting(setting("hideOff"), true);
  const [expandedList, setExpanded] = useLocalSetting<string[]>(
    setting("expanded"),
    [],
  );
  const [collapsedList, setCollapsed] = useLocalSetting<string[]>(
    setting("collapsed"),
    [],
  );
  const [page, setPage] = useState(0);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [pastId, setPastId] = useState<string | null>(null);
  const [width, containerRef] = useWidth<HTMLDivElement>();
  const past = useVersion(projectId, pastId);

  const now = today();
  const hides = view === "day" && hideOff;
  const calendar = useMemo(() => {
    const holidays = new Map<number, string>(
      JP_HOLIDAYS.map(([d, name]) => [dayFromYmd(d), name]),
    );
    for (const h of [...data.holidays.statutory, ...data.holidays.company]) {
      holidays.set(dayFromYmd(h.date), h.name);
    }
    return makeCalendar(holidays, hides);
  }, [data.holidays, hides]);

  const statusOf = useMemo(
    () => statusGroupOf(data.columns, data.plan?.statusGroups ?? {}),
    [data.columns, data.plan?.statusGroups],
  );
  const live = useMemo(
    () =>
      data.plan
        ? buildModel({
            tasks: data.tasks,
            relations: data.relations,
            plan: data.plan,
            statusOf,
          })
        : null,
    [data.tasks, data.relations, data.plan, statusOf],
  );
  const pastModel = useMemo(
    () =>
      past.data
        ? buildModel({
            tasks: versionTasks(past.data, data.allTasks, projectId),
            relations: data.relations,
            plan: past.data.plan,
            statusOf,
          })
        : null,
    [past.data, data.allTasks, data.relations, projectId, statusOf],
  );
  const showingPast = pastId !== null;
  const model = showingPast ? pastModel : live;
  const editable = data.canEdit && !showingPast;

  const timelineWidth = Math.max(width - LEFT_WIDTH, 320);
  const scale = useMemo(
    () => buildScale(rangeFor(view, now, page), calendar, hides, timelineWidth),
    [view, now, page, calendar, hides, timelineWidth],
  );

  const drag = useTimelineDrag({
    model,
    scale,
    calendar,
    canEdit: editable,
    onOpen: openTask,
    onCommit: async (before, after) => {
      const writes: Promise<unknown>[] = [
        writeTasks("drag", describeChanges(before, after)),
      ];
      for (const frame of after.frames) {
        const old = before.frames.find((f) => f.id === frame.id);
        if (old && (old.start !== frame.start || old.end !== frame.end)) {
          writes.push(
            planApi.updateSprint(frame.id, {
              name: frame.name,
              ...span(frame),
            }),
          );
        }
      }
      await Promise.all(writes);
      drag.clearDraft();
    },
    onCreate: (start, end, where: CreateWhere) =>
      void createTask({
        start,
        end,
        status:
          data.columns.find((c) => !c.isFinal)?.slug ??
          data.columns[0]?.slug ??
          "to-do",
        kindFieldId: data.kindFieldId,
        where:
          where.kind === "kid"
            ? {
                kind: "kid",
                parentId: where.parentId,
                parentKind: data.kinds.get(where.parentId),
              }
            : where,
      }),
  });

  const shown = drag.draft ?? model;
  const expanded = useMemo(() => new Set(expandedList), [expandedList]);
  const collapsed = useMemo(() => new Set(collapsedList), [collapsedList]);
  const layout = useMemo(
    () =>
      shown
        ? layoutRows(shown, { expanded, collapsed, blanks: editable })
        : null,
    [shown, expanded, collapsed, editable],
  );
  const flagged = useMemo(
    () => (shown ? outOfBounds(shown) : new Set<string>()),
    [shown],
  );
  const flaggedShapes = useMemo(
    () => new Set([...flagged, ...(shown ? overflowingBoxes(shown) : [])]),
    [flagged, shown],
  );

  // One snapshot a day, sent by whichever editor opens the gantt first.
  const snapshotSent = useRef(false);
  useEffect(() => {
    if (!live || !data.canEdit || data.isLoading || snapshotSent.current)
      return;
    snapshotSent.current = true;
    void historyApi.saveDaily(snapshotOf(live)).catch(() => undefined);
  }, [live, data.canEdit, data.isLoading, historyApi]);

  // Tasks whose dates in the version shown differ from today's.
  const changedIds = useMemo(() => {
    const ids = new Set<string>();
    if (!past.data || !live) return ids;
    for (const [id, saved] of Object.entries(past.data.tasks)) {
      const bar = findBar(live, id);
      const now = bar ? span(bar) : null;
      if (
        now &&
        saved.start &&
        saved.end &&
        (now.start !== saved.start || now.end !== saved.end)
      ) {
        ids.add(id);
      }
    }
    return ids;
  }, [past.data, live]);

  const kindOf = (taskId: string): Kind => {
    const kind = data.kinds.get(taskId);
    return kind === "テーマ"
      ? "theme"
      : kind === "一時タスク"
        ? "adhoc"
        : "other";
  };
  const titleOf = (taskId: string, saved: string) =>
    data.allTasks.find((x) => x.id === taskId)?.title ?? (saved || "—");
  const nameOf = (userId: string | null) =>
    userId ? (data.members.get(userId) ?? "") : "";

  const restore = (
    targets: { id: string; title: string; to: TaskChange["to"] }[],
  ) => {
    const changes = targets.flatMap(({ id, title, to }) => {
      const bar = live ? findBar(live, id) : null;
      const from = bar ? span(bar) : null;
      return from && to && (from.start !== to.start || from.end !== to.end)
        ? [{ id, title, from, to }]
        : [];
    });
    return writeTasks("restore", changes);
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

  return (
    <section className="ksg-view" ref={containerRef}>
      <Toolbar
        view={view}
        onView={(v) => {
          setView(v);
          setPage(0);
        }}
        hideOff={hideOff}
        onHideOff={setHideOff}
        onPage={(delta) => setPage(delta === null ? 0 : page + delta)}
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
          data.canAdmin && !showingPast
            ? () => setDialog({ type: "statusGroups" })
            : null
        }
        past={
          showingPast
            ? {
                name:
                  past.data?.name ?? past.data?.id.replace("daily-", "") ?? "…",
                onRestoreAll:
                  data.canAdmin && past.data
                    ? async () => {
                        const version = past.data;
                        if (!version) return;
                        await restore(
                          Object.entries(version.tasks).map(([id, s]) => ({
                            id,
                            title: s.title,
                            to: { start: s.start, end: s.end },
                          })),
                        );
                        if (await planApi.restorePlan(version.id))
                          setPastId(null);
                      }
                    : null,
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
            model={shown}
            canEdit={editable}
            kindOf={kindOf}
            expanded={expanded}
            onToggleRow={(id) => setExpanded(toggled(expandedList, id))}
            onToggleSprint={(id) => setCollapsed(toggled(collapsedList, id))}
            onOpenTask={openTask}
            onEditSprint={
              editable
                ? (id) => setDialog({ type: "sprint", sprintId: id })
                : null
            }
            onDropRow={(id, drop) => {
              const placed = live ? placeRow(rowGroups(live), id, drop) : null;
              if (!placed) return;
              void (placed.moved
                ? planApi.setMembership(id, placed.sprintId, placed.order)
                : planApi.setOrder(placed.order));
            }}
            onRestoreTask={
              showingPast && data.canEdit && past.data
                ? {
                    ids: changedIds,
                    run: (id) => {
                      const saved = past.data?.tasks[id];
                      if (saved)
                        void restore([
                          {
                            id,
                            title: saved.title,
                            to: { start: saved.start, end: saved.end },
                          },
                        ]);
                    },
                  }
                : null
            }
            t={t}
          />
          <div className="ksg-canvas">
            <Timeline
              layout={layout}
              width={timelineWidth}
              scale={scale}
              view={view}
              calendar={calendar}
              today={now}
              kindOf={kindOf}
              flagged={flaggedShapes}
              hitId={drag.hitId}
              ghost={drag.ghost}
              editable={editable}
              handlers={drag.handlers}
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
      {dialog?.type === "statusGroups" && (
        <StatusGroupsDialog
          columns={data.columns}
          groups={data.plan?.statusGroups ?? {}}
          onSave={planApi.setStatusGroups}
          onClose={() => setDialog(null)}
          t={t}
        />
      )}
      {dialog?.type === "history" && (
        <HistoryDialog
          projectId={projectId}
          canEdit={data.canEdit}
          titleOf={titleOf}
          nameOf={nameOf}
          onView={(id) => {
            setPastId(id);
            setDialog(null);
          }}
          onSaveVersion={(name) =>
            live
              ? historyApi.saveNamed(name, snapshotOf(live))
              : Promise.resolve()
          }
          onRestoreChange={(change) =>
            void restore([
              { id: change.id, title: change.title, to: change.from },
            ])
          }
          onClose={() => setDialog(null)}
          t={t}
        />
      )}
    </section>
  );
}
