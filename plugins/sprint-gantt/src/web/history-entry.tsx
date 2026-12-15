import type { TranslateFunction } from "@kaneo/plugin-sdk/web";
import { RotateCcw } from "lucide-react";
import type { ChangeEntry, ParentChange } from "../shared/history.js";
import type { RestoreTarget } from "./history-changes.js";
import { spanText, time } from "./history-format.js";
import { planSummary } from "./plan-summary.js";

type Props = {
  entry: ChangeEntry;
  canRestore: boolean;
  titleOf: (taskId: string, saved: string) => string;
  nameOf: (userId: string | null) => string;
  onRestore: (target: RestoreTarget) => void;
  onRestoreParent: (change: ParentChange) => void;
  t: TranslateFunction;
};

// One logged change: who and when, plan changes in words, and task dates.
export function HistoryEntry({ entry, ...props }: Props) {
  const { t } = props;
  const lines = entry.plan
    ? planSummary(entry.plan.before, entry.plan.after)
    : [];
  const parents = entry.parents ?? [];
  // Older logs hold saves that changed nothing; there is nothing to show.
  if (lines.length + entry.tasks.length + parents.length === 0) return null;
  const parentName = (ref: ParentChange["from"]) =>
    ref ? props.titleOf(ref.id, ref.title) : t("history.topLevel");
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
          props.canRestore && from?.start && from.end
            ? { start: from.start, end: from.end }
            : null;
        return (
          <span key={change.id} className="ksg-row">
            <span className="ksg-truncate">
              {props.titleOf(change.id, change.title)}
            </span>
            <span className="ksg-muted">
              {spanText(change.from)} → {spanText(change.to)}
            </span>
            {back && (
              <button
                type="button"
                className="ksg-icon"
                aria-label={t("history.restoreTask")}
                title={t("history.restoreTask")}
                onClick={() =>
                  props.onRestore({
                    id: change.id,
                    title: change.title,
                    to: back,
                  })
                }
              >
                <RotateCcw size={13} />
              </button>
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
          {props.canRestore && (
            <button
              type="button"
              className="ksg-icon"
              aria-label={t("history.restoreParent")}
              title={t("history.restoreParent")}
              onClick={() => props.onRestoreParent(change)}
            >
              <RotateCcw size={13} />
            </button>
          )}
        </span>
      ))}
    </li>
  );
}
