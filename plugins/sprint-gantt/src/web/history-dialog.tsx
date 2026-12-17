import type { TranslateFunction } from "@kaneo/plugin-sdk/web";
import { useEffect, useRef, useState } from "react";
import type {
  ArchiveChange,
  MoveChange,
  ParentChange,
  VersionMeta,
} from "../shared/history.js";
import type { RestoreTarget } from "./history-changes.js";
import { HistoryEntry, type NotDrawn } from "./history-entry.js";
import { groupEntries } from "./history-group.js";
import { day, time } from "./history-format.js";
import { useHistoryDay, useHistoryDays } from "./use-history-api.js";
import { VersionForm } from "./version-form.js";

type Props = {
  projectId: string;
  versions: readonly VersionMeta[];
  canEdit: boolean;
  present: (taskId: string) => boolean;
  notDrawn: (taskId: string) => NotDrawn | null;
  titleOf: (taskId: string, saved: string) => string;
  sprintName: (sprintId: string) => string;
  nameOf: (userId: string | null) => string;
  onView: (versionId: string) => void;
  // Null when the version on screen cannot be saved.
  onSaveVersion: ((name: string) => Promise<void>) | null;
  onRestoreChange: (target: RestoreTarget) => void;
  onRestoreParent: (change: ParentChange) => void;
  onRestoreMove: (change: MoveChange) => void;
  onUnarchive: (change: ArchiveChange) => void;
  onClose: () => void;
  t: TranslateFunction;
};

export function HistoryDialog(props: Props) {
  const { t } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const days = useHistoryDays(props.projectId, true);
  const [picked, setPicked] = useState<string | null>(null);
  const shownDay = picked ?? days.data?.at(-1) ?? null;
  const entries = useHistoryDay(props.projectId, shownDay);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="ksg-dialog ksg-dialog--wide"
      onClose={props.onClose}
      aria-label={t("history.title")}
    >
      <div className="ksg-history">
        <section
          className="ksg-history-versions"
          aria-label={t("history.versions")}
        >
          {props.onSaveVersion && (
            <VersionForm onSave={props.onSaveVersion} t={t} />
          )}
          <ul className="ksg-list">
            {[...props.versions].reverse().map((v) => (
              <li key={v.id}>
                <button
                  type="button"
                  className="ksg-list-button"
                  onClick={() => props.onView(v.id)}
                >
                  <span
                    className={v.kind === "named" ? "ksg-strong" : "ksg-muted"}
                  >
                    {v.name ?? day(v.id.slice("daily-".length))}
                  </span>
                  <span className="ksg-muted">
                    {v.kind === "named"
                      ? `${new Date(v.at).toLocaleDateString()} ${time(v.at)}`
                      : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section
          className="ksg-history-changes"
          aria-label={t("history.changes")}
        >
          <div className="ksg-row ksg-days">
            {[...(days.data ?? [])]
              .reverse()
              .slice(0, 14)
              .map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={d === shownDay}
                  className={`ksg-chip${d === shownDay ? " ksg-active" : ""}`}
                  onClick={() => setPicked(d)}
                >
                  {day(d)}
                </button>
              ))}
          </div>
          <ul className="ksg-list">
            {groupEntries(entries.data ?? [])
              .reverse()
              .map((entry) => (
                <HistoryEntry
                  key={entry.id}
                  entry={entry}
                  canRestore={props.canEdit}
                  present={props.present}
                  notDrawn={props.notDrawn}
                  titleOf={props.titleOf}
                  nameOf={props.nameOf}
                  sprintName={props.sprintName}
                  onRestore={props.onRestoreChange}
                  onRestoreParent={props.onRestoreParent}
                  onRestoreMove={props.onRestoreMove}
                  onUnarchive={props.onUnarchive}
                  t={t}
                />
              ))}
          </ul>
        </section>
      </div>
      <div className="ksg-actions">
        <span className="ksg-spacer" />
        <button
          type="button"
          className="ksg-button"
          onClick={() => ref.current?.close()}
        >
          {t("common.close")}
        </button>
      </div>
    </dialog>
  );
}
