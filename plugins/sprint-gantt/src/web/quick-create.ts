import type { Calendar } from "./calendar.js";
import type { NewTask } from "./create-bar.js";
import { arrangementOf, type Model } from "./model.js";
import { placeNew } from "./place-new.js";
import type { GanttData } from "./use-gantt-data.js";
import type { useCreateTask } from "./use-create-task.js";

type Deps = {
  data: Pick<GanttData, "kinds" | "columns" | "kindFieldId" | "work">;
  createTask: ReturnType<typeof useCreateTask>;
  now: number;
  calendar: Calendar;
};

// Creates a task from the toolbar form: where and when it goes, its status,
// and its 種別 (a sub-task takes its parent's) and 作業.
export const makeQuickCreate =
  ({ data, createTask, now, calendar }: Deps) =>
  async (model: Model, task: NewTask) => {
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
