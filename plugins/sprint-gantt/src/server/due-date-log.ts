import { dayFromIso, ymdFromDay } from "../shared/day.js";
import type { Kaneo } from "./context.js";
import { historyStore } from "./history-store.js";

const ymd = (iso: string | null) => {
  const day = dayFromIso(iso);
  return day === null ? null : ymdFromDay(day);
};

// Due dates changed outside the gantt (card detail, API, MCP) still reach the
// history. Kaneo sends no event for start dates; the daily snapshot has them.
export function logDueDateChanges(kaneo: Kaneo) {
  kaneo.on("task.due_date_changed", async (event) => {
    await historyStore(kaneo, event.workspaceId, event.actorId).log(
      event.projectId,
      {
        reason: "dueDate",
        tasks: [
          {
            id: event.taskId,
            title: "",
            from: { start: null, end: ymd(event.from) },
            to: { start: null, end: ymd(event.to) },
          },
        ],
      },
    );
  });
}
