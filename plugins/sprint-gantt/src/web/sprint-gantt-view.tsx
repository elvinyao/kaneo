import {
  type ProjectViewProps,
  useOpenTask,
  useT,
  useToast,
} from "@kaneo/plugin-sdk/web";
import { useMemo, useRef, useState } from "react";
import { today } from "../shared/day.js";
import type { ParentChange } from "../shared/history.js";
import { CreateBar } from "./create-bar.js";
import { outOfBounds, overflowingBoxes } from "./edit.js";
import { ganttLook } from "./gantt-look.js";
import { describeChanges, snapshotOf } from "./history-changes.js";
import { layoutRows } from "./layout.js";
import { LeftColumn } from "./left-column.js";
import { parentsOf } from "./model.js";
import { pullBack } from "./pull-back.js";
import { makeQuickCreate } from "./quick-create.js";
import { makeSaveEdit } from "./save-edit.js";
import { SubBar } from "./sub-bar.js";
import { Timeline } from "./timeline.js";
import { Toolbar } from "./toolbar.js";
import { useArchiveSelected } from "./use-archive-selected.js";
import { useArchiveTask } from "./use-archive-task.js";
import { useCenterToday } from "./use-center-today.js";
import { useColorApi } from "./use-color-api.js";
import { useCreateTask } from "./use-create-task.js";
import { useDailySnapshot } from "./use-daily-snapshot.js";
import { useGanttData } from "./use-gantt-data.js";
import { useGanttModels } from "./use-gantt-models.js";
import { useHistoryApi } from "./use-history-api.js";
import { useNotDrawn } from "./use-not-drawn.js";
import { useParentWriter } from "./use-parent-writer.js";
import { usePlanApi } from "./use-plan-api.js";
import { useRestore } from "./use-restore.js";
import { useTaskWriter } from "./use-task-writer.js";
import { useTimelineEdit } from "./use-timeline-edit.js";
import { useViewSettings } from "./use-view-settings.js";
import { type Dialog, ViewDialogs } from "./view-dialogs.js";

const toggled = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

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
  const settings = useViewSettings(workspaceId);
  const { user, view, hide, collapsedList } = settings;
  const [dialog, setDialog] = useState<Dialog>(null);
  const [pastId, setPastId] = useState<string | null>(null);
  const canvas = useRef<HTMLDivElement>(null);

  const now = today();
  const {
    past,
    calendar,
    live,
    whole,
    known,
    versions,
    showingPast,
    model,
    scale,
  } = useGanttModels({ data, projectId, pastId, hide, view, now });
  const versionList = versions.data ?? [];
  // Only admins change the plan in the gantt (DESIGN.md).
  const editable = data.canAdmin && !showingPast;
  const collapsed = useMemo(() => new Set(collapsedList), [collapsedList]);

  const titleOf = (taskId: string, saved: string) =>
    data.allTasks.find((x) => x.id === taskId)?.title ?? (saved || "—");
  const moveParents = (changes: ParentChange[]) =>
    writeParents(changes, {
      relations: data.relations,
      kindFieldId: data.kindFieldId,
      kinds: data.kinds,
    });
  const save = makeSaveEdit({
    writeTasks,
    moveParents,
    historyApi,
    planApi,
    known,
    titleOf,
    toast,
    t,
  });
  const edit = useTimelineEdit({
    model,
    scale,
    calendar,
    canEdit: editable,
    collapsed,
    layoutOf: (m, laneOf) =>
      layoutRows(m, collapsed, { row: editable, laneOf }),
    onOpen: openTask,
    onCommit: (before, after, target) =>
      void save(before, after, target).then(edit.settle),
  });
  const archiving = useArchiveSelected({
    data,
    live,
    known,
    editable,
    edit,
    planApi,
    archiver,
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

  const ready = Boolean(layout) && !data.isLoading;
  const scrollTo = useCenterToday({
    canvasRef: canvas,
    ready,
    scale,
    now,
    view,
    hide,
  });
  useDailySnapshot(whole, data, historyApi);
  const notDrawn = useNotDrawn(data, live);
  const restoring = useRestore({
    data,
    live,
    whole,
    past,
    showingPast,
    writeTasks,
    moveParents,
    historyApi,
    planApi,
    moveTo: edit.moveTo,
    setPastId,
    titleOf,
    toast,
    t,
  });

  const workColors = data.plan?.workColors ?? {};
  const look = ganttLook(calendar, data, workColors);
  const create = makeQuickCreate({ data, createTask, now, calendar });

  if (data.error)
    return <p className="ksg-view ksg-muted">{t("error.load")}</p>;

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
  const activeLive = editable && !data.isLoading ? live : null;
  // Members and viewers see the plan but cannot change it here.
  const viewOnly = !data.canAdmin && !data.isLoading && Boolean(live);

  return (
    <section className="ksg-view">
      <Toolbar
        view={view}
        onView={settings.setView}
        hide={hide}
        onHide={settings.setHide}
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
        past={restoring.shownVersion}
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
        <SubBar
          data={data}
          workColors={workColors}
          viewOnly={viewOnly}
          archiving={archiving}
          t={t}
        />
      )}
      {layout && shown && !data.isLoading && (
        <div className="ksg-body">
          <LeftColumn
            layout={layout}
            width={settings.leftWidth}
            onResize={settings.setLeftWidth}
            movingId={edit.movingId}
            workdays={look.workdays}
            collapsed={collapsed}
            onToggle={(id) => settings.setCollapsed(toggled(collapsedList, id))}
            onMove={editable ? edit.moveTo : null}
            onOpenTask={openTask}
            onEditSprint={
              editable
                ? (id) => setDialog({ type: "sprint", sprintId: id })
                : null
            }
            restorable={restoring.restorable}
            onRestore={restoring.restoreIds}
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
      <ViewDialogs
        dialog={dialog}
        setDialog={setDialog}
        setPastId={setPastId}
        projectId={projectId}
        data={data}
        planApi={planApi}
        saveColors={saveColors}
        user={user}
        workColors={workColors}
        now={now}
        versionList={versionList}
        saveVersion={saveVersion}
        titleOf={titleOf}
        notDrawn={notDrawn}
        restoring={restoring}
        onUnarchive={archiving.unarchive}
        t={t}
      />
    </section>
  );
}
