import {
  type ProjectViewProps,
  useOpenTask,
  usePluginApi,
  useT,
  useToast,
  useUpdateTask,
} from "@kaneo/plugin-sdk/web";
import { useQueryClient } from "@tanstack/react-query";
import { type PointerEvent, useMemo, useRef, useState } from "react";
import type { Sprint } from "../shared/plan.js";
import { makeCalendar } from "./calendar.js";
import { dayFromYmd, isoFromDay, partsOf, today, ymdFromDay } from "./day.js";
import {
  changedTasks,
  clampDrag,
  type DragMode,
  type DragTarget,
  outOfBounds,
} from "./drag-rules.js";
import { JP_HOLIDAYS } from "./jp-holidays.js";
import { layoutRows } from "./layout.js";
import { LeftColumn } from "./left-column.js";
import { buildModel, type Model } from "./model.js";
import { buildScale, rangeFor, type ViewScale } from "./scale.js";
import { statusGroupOf } from "./status-group.js";
import { Timeline } from "./timeline.js";
import { Toolbar } from "./toolbar.js";
import { planKey, useGanttData } from "./use-gantt-data.js";
import { useLocalSetting } from "./use-local-setting.js";
import { useWidth } from "./use-width.js";

const LEFT_WIDTH = 280;

type Drag = { target: DragTarget; x0: number; base: Model; moved: boolean };

// The box a dragged bar is held inside, highlighted when the drag is clamped.
function containerOf(model: Model, target: DragTarget): string {
  if (target.kind === "frame") return target.id;
  for (const frame of [...model.frames, { id: null, items: model.loose }]) {
    for (const item of frame.items) {
      if (target.kind === "item" && item.id === target.id) {
        return target.mode === "move" ? (frame.id ?? item.id) : item.id;
      }
      if (item.kids.some((k) => k.id === target.id)) return item.id;
    }
  }
  return target.id;
}

export function SprintGanttView({ workspaceId, projectId }: ProjectViewProps) {
  const t = useT();
  const openTask = useOpenTask();
  const updateTask = useUpdateTask();
  const toast = useToast();
  const api = usePluginApi();
  const queryClient = useQueryClient();
  const data = useGanttData(workspaceId, projectId);

  const [view, setView] = useLocalSetting<ViewScale>(
    `${workspaceId}:scale`,
    "week",
  );
  const [hideOff, setHideOff] = useLocalSetting(`${workspaceId}:hideOff`, true);
  const [page, setPage] = useState(0);
  const [width, containerRef] = useWidth<HTMLDivElement>();
  const [draft, setDraft] = useState<Model | null>(null);
  const [hitId, setHitId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const drag = useRef<Drag | null>(null);
  const latest = useRef<Model | null>(null);

  const now = today();
  const hides = view === "day" && hideOff;
  const calendar = useMemo(() => {
    const holidays = new Map<number, string>(
      JP_HOLIDAYS.map(([d, name]) => [dayFromYmd(d), name]),
    );
    for (const h of data.holidays) holidays.set(dayFromYmd(h.date), h.name);
    return makeCalendar(holidays, hides);
  }, [data.holidays, hides]);

  const model = useMemo(
    () =>
      data.plan
        ? buildModel({
            tasks: data.tasks,
            relations: data.relations,
            plan: data.plan,
            statusOf: statusGroupOf(data.columns),
          })
        : null,
    [data.tasks, data.relations, data.plan, data.columns],
  );
  const shown = draft ?? model;
  const layout = useMemo(() => (shown ? layoutRows(shown) : null), [shown]);
  const flagged = useMemo(
    () => (shown ? outOfBounds(shown) : new Set<string>()),
    [shown],
  );
  const timelineWidth = Math.max(width - LEFT_WIDTH, 320);
  const scale = useMemo(
    () => buildScale(rangeFor(view, now, page), calendar, hides, timelineWidth),
    [view, now, page, calendar, hides, timelineWidth],
  );

  const refreshPlan = () =>
    queryClient.invalidateQueries({ queryKey: planKey(projectId) });
  const failed = () => toast.error(t("error.save"));
  const kindOf = (taskId: string) => {
    const kind = data.kinds.get(taskId);
    return kind === "テーマ"
      ? "theme"
      : kind === "一時タスク"
        ? "adhoc"
        : "other";
  };

  const sprintBody = (s: Sprint) => ({
    name: s.name,
    start: s.start,
    end: s.end,
  });
  const addSprint = () => {
    const name = window.prompt(t("sprint.namePrompt"), t("sprint.defaultName"));
    if (!name) return;
    const p = partsOf(now);
    const start = dayFromYmd(
      `${p.year}-${String(p.month).padStart(2, "0")}-01`,
    );
    api
      .post(`/projects/${projectId}/sprints`, {
        name,
        start: ymdFromDay(start),
        end: ymdFromDay(start + 59),
      })
      .then(refreshPlan, failed);
  };
  const renameSprint = (s: Sprint) => {
    const name = window.prompt(t("sprint.namePrompt"), s.name);
    if (!name) return;
    api
      .put(`/projects/${projectId}/sprints/${s.id}`, { ...sprintBody(s), name })
      .then(refreshPlan, failed);
  };
  const removeSprint = (s: Sprint) => {
    if (!window.confirm(t("sprint.removeConfirm", { name: s.name }))) return;
    api
      .delete(`/projects/${projectId}/sprints/${s.id}`)
      .then(refreshPlan, failed);
  };
  const assign = (taskId: string, sprintId: string | null) =>
    api
      .put(`/projects/${projectId}/membership/${taskId}`, { sprintId })
      .then(refreshPlan, failed);

  const commit = (base: Model, after: Model) => {
    const writes: Promise<unknown>[] = changedTasks(base, after).map((c) =>
      updateTask(c.id, {
        startDate: isoFromDay(c.start),
        dueDate: isoFromDay(c.end),
      }),
    );
    for (const frame of after.frames) {
      const old = base.frames.find((f) => f.id === frame.id);
      if (old && (old.start !== frame.start || old.end !== frame.end)) {
        writes.push(
          api.put(`/projects/${projectId}/sprints/${frame.id}`, {
            name: frame.name,
            start: ymdFromDay(frame.start),
            end: ymdFromDay(frame.end),
          }),
        );
      }
    }
    Promise.all(writes)
      .then(refreshPlan, failed)
      .finally(() => setDraft(null));
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const el = (e.target as Element).closest<SVGElement>("[data-kind]");
    if (!el || !model) return;
    const kind = el.dataset.kind as DragTarget["kind"];
    let mode = (el.dataset.mode as DragMode | undefined) ?? "move";
    if (kind !== "frame") {
      const box = el.getBoundingClientRect();
      if (box.width > 16 && e.clientX - box.left < 6) mode = "start";
      else if (box.width > 16 && box.right - e.clientX < 6) mode = "end";
    }
    drag.current = {
      target: { kind, id: el.dataset.id ?? "", mode },
      x0: e.clientX,
      base: model,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !data.canEdit) return;
    const n = Math.round((e.clientX - d.x0) / scale.pxPerDay);
    if (n === 0 && !d.moved) return;
    d.moved = true;
    const result = clampDrag(d.base, d.target, n, calendar.shift);
    latest.current = result.model;
    setDraft(result.model);
    const clamped = result.applied !== n;
    setHitId(clamped ? containerOf(d.base, d.target) : null);
    setMessage(clamped ? t("notice.clamped") : null);
  };

  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    setHitId(null);
    setMessage(null);
    if (!d) return;
    if (!d.moved) {
      if (d.target.kind !== "frame") openTask(d.target.id);
      return;
    }
    if (latest.current) commit(d.base, latest.current);
  };

  if (data.error)
    return <p className="ksg-view ksg-muted">{t("error.load")}</p>;

  const notices = [
    message,
    flagged.size > 0 ? t("notice.outOfBounds", { count: flagged.size }) : null,
    shown && shown.undated > 0
      ? t("notice.undated", { count: shown.undated })
      : null,
  ].filter((n): n is string => Boolean(n));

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
        canEdit={data.canEdit}
        onAddSprint={addSprint}
        notices={notices}
        t={t}
      />
      {layout && data.plan && !data.isLoading && (
        <div className="ksg-body">
          <LeftColumn
            rows={layout.rows}
            height={layout.height}
            sprints={data.plan.sprints}
            canEdit={data.canEdit}
            kindOf={kindOf}
            onOpen={openTask}
            onAssign={assign}
            onRename={renameSprint}
            onRemove={removeSprint}
            t={t}
          />
          <div
            className={`ksg-canvas${data.canEdit ? " ksg-editable" : ""}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            <Timeline
              rows={layout.rows}
              frameBoxes={layout.frameBoxes}
              height={layout.height}
              width={timelineWidth}
              scale={scale}
              view={view}
              calendar={calendar}
              today={now}
              kindOf={kindOf}
              flagged={flagged}
              hitId={hitId}
              canEdit={data.canEdit}
              todayLabel={t("rows.today")}
            />
          </div>
        </div>
      )}
    </section>
  );
}
