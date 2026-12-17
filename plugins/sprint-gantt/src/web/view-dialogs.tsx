import type { PluginUser, TranslateFunction } from "@kaneo/plugin-sdk/web";
import { partsOf, ymdFromDay } from "../shared/day.js";
import type { ArchiveChange, VersionMeta } from "../shared/history.js";
import { ColorsDialog } from "./colors-dialog.js";
import { HistoryDialog } from "./history-dialog.js";
import { SprintDialog } from "./sprint-dialog.js";
import { StatusGroupsDialog } from "./status-groups-dialog.js";
import type { useColorApi } from "./use-color-api.js";
import type { GanttData } from "./use-gantt-data.js";
import type { useNotDrawn } from "./use-not-drawn.js";
import type { usePlanApi } from "./use-plan-api.js";
import type { useRestore } from "./use-restore.js";

export type Dialog =
  | { type: "sprint"; sprintId: string | null }
  | { type: "history" }
  | { type: "statusGroups" }
  | { type: "colors" }
  | null;

type Props = {
  dialog: Dialog;
  setDialog: (dialog: Dialog) => void;
  setPastId: (id: string | null) => void;
  projectId: string;
  data: GanttData;
  planApi: ReturnType<typeof usePlanApi>;
  saveColors: ReturnType<typeof useColorApi>;
  user: PluginUser | null;
  workColors: Readonly<Record<string, string>>;
  now: number;
  versionList: readonly VersionMeta[];
  saveVersion: ((name: string) => Promise<void>) | null;
  titleOf: (taskId: string, saved: string) => string;
  notDrawn: ReturnType<typeof useNotDrawn>;
  restoring: ReturnType<typeof useRestore>;
  onUnarchive: (change: ArchiveChange) => void;
  t: TranslateFunction;
};

// The dialog open over the gantt, if any: a Sprint, status groups, colours
// or history.
export function ViewDialogs({
  dialog,
  setDialog,
  setPastId,
  projectId,
  data,
  planApi,
  saveColors,
  user,
  workColors,
  now,
  versionList,
  saveVersion,
  titleOf,
  notDrawn,
  restoring,
  onUnarchive,
  t,
}: Props) {
  const { restore, restoreParent, restoreMove } = restoring;
  const nameOf = (userId: string | null) =>
    userId ? (data.members.get(userId) ?? "") : "";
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
  // Whether a task is on the gantt now; archived or deleted ones are not.
  const present = (id: string) => data.allTasks.some((x) => x.id === id);

  return (
    <>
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
          onRestoreMove={restoreMove}
          onUnarchive={onUnarchive}
          onClose={() => setDialog(null)}
          t={t}
        />
      )}
    </>
  );
}
