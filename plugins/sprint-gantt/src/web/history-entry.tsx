import type { TranslateFunction } from "@kaneo/plugin-sdk/web";
import { RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import type {
  ArchiveChange,
  ChangeEntry,
  MoveChange,
  ParentChange,
} from "../shared/history.js";
import type { RestoreTarget } from "./history-changes.js";
import { spanText, time } from "./history-format.js";
import { planSummary } from "./plan-summary.js";

// Kaneo's filters hide the task, or it has no dates to draw.
export type NotDrawn = "filtered" | "undated";

type Props = {
  entry: ChangeEntry;
  canRestore: boolean;
  // Whether a task is on the gantt now; archived or deleted ones are not.
  present: (taskId: string) => boolean;
  // Why a present task is not drawn now, or null when it is.
  notDrawn: (taskId: string) => NotDrawn | null;
  titleOf: (taskId: string, saved: string) => string;
  nameOf: (userId: string | null) => string;
  sprintName: (sprintId: string) => string;
  onRestore: (target: RestoreTarget) => void;
  onRestoreParent: (change: ParentChange) => void;
  onRestoreMove: (change: MoveChange) => void;
  onUnarchive: (change: ArchiveChange) => void;
  t: TranslateFunction;
};

// One logged change (or one person's run of them): who and when, plan
// changes in words, and each task with where it started and ended up.
export function HistoryEntry({ entry, ...props }: Props) {
  const { t } = props;
  const parents = entry.parents ?? [];
  const moved = entry.moved ?? [];
  const archived = entry.archived ?? [];
  // A named move already says what the plan's rows and Sprints did.
  const named = moved.length + parents.length > 0;
  const lines = (
    entry.plan ? planSummary(entry.plan.before, entry.plan.after) : []
  ).filter((line) => !named || (line.key !== "moved" && line.key !== "rows"));
  // Older logs hold saves that changed nothing; there is nothing to show.
  if (
    lines.length +
      entry.tasks.length +
      parents.length +
      moved.length +
      archived.length ===
    0
  )
    return null;
  const parentName = (ref: ParentChange["from"]) =>
    ref ? props.titleOf(ref.id, ref.title) : t("history.topLevel");
  const placeText = (place: MoveChange["from"]) =>
    "parentId" in place
      ? t("history.lane", {
          parent: props.titleOf(place.parentId, ""),
          n: place.lane + 1,
        })
      : t("history.row", {
          sprint: place.frameId
            ? props.sprintName(place.frameId)
            : t("create.noSprint"),
          n: place.row + 1,
        });
  const restoreButton = (label: string, onClick: () => void) => (
    <button
      type="button"
      className="ksg-icon"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <RotateCcw size={13} />
    </button>
  );
  const note = (key: string) => (
    <span className="ksg-muted ksg-gone">{t(key)}</span>
  );
  // A task that is no longer on the gantt cannot be put back from here.
  const action = (id: string, button: ReactNode) =>
    !props.present(id) ? note("history.gone") : props.canRestore && button;
  // Only a task drawn now can be moved back to its place.
  const moveAction = (id: string, button: ReactNode) => {
    const why = props.present(id) ? props.notDrawn(id) : null;
    return why ? note(`history.${why}`) : action(id, button);
  };

  return (
    <li className="ksg-entry">
      <span className="ksg-muted">
        {time(entry.at)} {props.nameOf(entry.userId)}
      </span>
      {lines.map((line) => (
        <span key={`${line.key}:${"name" in line ? line.name : ""}`}>
          {t(`history.plan.${line.key}`, line)}
        </span>
      ))}
      {entry.tasks.map((change) => {
        // Only a change from two known dates can be put back.
        const from = change.from;
        const back =
          from?.start && from.end ? { start: from.start, end: from.end } : null;
        return (
          <span key={change.id} className="ksg-row">
            <span className="ksg-truncate">
              {props.titleOf(change.id, change.title)}
            </span>
            <span className="ksg-muted">
              {spanText(change.from)} → {spanText(change.to)}
            </span>
            {back &&
              action(
                change.id,
                restoreButton(t("history.restoreTask"), () =>
                  props.onRestore({
                    id: change.id,
                    title: change.title,
                    to: back,
                  }),
                ),
              )}
          </span>
        );
      })}
      {parents.map((change) => (
        <span key={`parent:${change.id}`} className="ksg-row">
          <span className="ksg-truncate">
            {props.titleOf(change.id, change.title)}
          </span>
          <span className="ksg-muted">
            {parentName(change.from)} → {parentName(change.to)}
          </span>
          {action(
            change.id,
            restoreButton(t("history.restoreParent"), () =>
              props.onRestoreParent(change),
            ),
          )}
        </span>
      ))}
      {moved.map((change) => (
        <span key={`move:${change.id}`} className="ksg-row">
          <span className="ksg-truncate">
            {props.titleOf(change.id, change.title)}
          </span>
          <span className="ksg-muted">
            {placeText(change.from)} → {placeText(change.to)}
          </span>
          {moveAction(
            change.id,
            restoreButton(t("history.restoreMove"), () =>
              props.onRestoreMove(change),
            ),
          )}
        </span>
      ))}
      {archived.map((change) => (
        <span key={`archive:${change.id}`} className="ksg-row">
          <span className="ksg-truncate">{change.title}</span>
          <span className="ksg-muted">
            {t(
              entry.reason === "unarchive"
                ? "history.unarchived"
                : "history.archived",
            )}
          </span>
          {entry.reason === "archive" &&
            props.canRestore &&
            !props.present(change.id) &&
            restoreButton(t("history.unarchive"), () =>
              props.onUnarchive(change),
            )}
        </span>
      ))}
    </li>
  );
}
