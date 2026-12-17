import { useCurrentUser } from "@kaneo/plugin-sdk/web";
import type { Hide } from "./calendar.js";
import { LEFT_WIDTH } from "./left-column.js";
import type { ViewScale } from "./scale.js";
import { useLocalSetting } from "./use-local-setting.js";

// How this user last left the gantt in this workspace, kept in the browser.
export function useViewSettings(workspaceId: string) {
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
  return {
    user,
    view,
    setView,
    hide,
    setHide,
    collapsedList,
    setCollapsed,
    leftWidth,
    setLeftWidth,
  };
}
