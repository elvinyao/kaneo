import { defineWeb } from "@kaneo/plugin-sdk/web";
import { GanttChartSquare } from "lucide-react";
import { SprintGanttView } from "./web/sprint-gantt-view.js";
import { translations } from "./web/translations.js";
import "./web.css";

export default defineWeb({
  projectViews: [
    {
      id: "sprint-gantt",
      title: "view.title",
      icon: GanttChartSquare,
      shortcut: "s",
      scope: "schedule",
      countsTask: (task) => task.startDate !== null || task.dueDate !== null,
      component: SprintGanttView,
    },
  ],
  translations,
});
