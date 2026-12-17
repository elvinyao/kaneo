import type { Calendar } from "./calendar.js";
import { personColor, workColor } from "./colors.js";
import type { Kind, Look } from "./timeline.js";
import type { GanttData } from "./use-gantt-data.js";

// How each bar is drawn: its workdays, 作業 colour, owner line and 種別.
export function ganttLook(
  calendar: Calendar,
  data: Pick<GanttData, "kinds" | "work" | "colors">,
  workColors: Readonly<Record<string, string>>,
): Look {
  const kindOf = (taskId: string): Kind => {
    const kind = data.kinds.get(taskId);
    return kind === "テーマ"
      ? "theme"
      : kind === "一時タスク"
        ? "adhoc"
        : "other";
  };
  return {
    workdays: (bar) => calendar.workdays(bar.start, bar.end),
    fill: (bar) => workColor(bar.work, data.work.options, workColors),
    owner: (bar) =>
      bar.assigneeId ? personColor(bar.assigneeId, data.colors) : null,
    kind: kindOf,
  };
}
