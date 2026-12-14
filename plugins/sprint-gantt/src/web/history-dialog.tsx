import type { TranslateFunction } from "@kaneo/plugin-sdk/web";
import { RotateCcw } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { dayFromYmd, shortLabel } from "../shared/day.js";
import type { ChangeEntry, ChangeSpan, TaskChange } from "../shared/history.js";
import { planSummary } from "./plan-summary.js";
import {
  useHistoryDay,
  useHistoryDays,
  useVersions,
} from "./use-history-api.js";

type Props = {
  projectId: string;
  canEdit: boolean;
  titleOf: (taskId: string, saved: string) => string;
  nameOf: (userId: string | null) => string;
  onView: (versionId: string) => void;
  onSaveVersion: (name: string) => Promise<void>;
  onRestoreChange: (change: TaskChange) => void;
  onClose: () => void;
  t: TranslateFunction;
};

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const day = (ymd: string) => shortLabel(dayFromYmd(ymd));
const spanText = (s: ChangeSpan | null) =>
  s ? [s.start, s.end].map((d) => (d ? day(d) : "…")).join("–") : "—";

export function HistoryDialog(props: Props) {
  const { t } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const versions = useVersions(props.projectId, true);
  const days = useHistoryDays(props.projectId, true);
  const [picked, setPicked] = useState<string | null>(null);
  const shownDay = picked ?? days.data?.at(-1) ?? null;
  const entries = useHistoryDay(props.projectId, shownDay);
  const [name, setName] = useState("");

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await props.onSaveVersion(name.trim());
    setName("");
  };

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
          {props.canEdit && (
            <form onSubmit={save} className="ksg-row">
              <input
                className="ksg-input"
                placeholder={t("history.versionName")}
                aria-label={t("history.versionName")}
                value={name}
                maxLength={100}
                onChange={(e) => setName(e.target.value)}
              />
              <button
                type="submit"
                className="ksg-button"
                disabled={!name.trim()}
              >
                {t("common.save")}
              </button>
            </form>
          )}
          <ul className="ksg-list">
            {[...(versions.data ?? [])].reverse().map((v) => (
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
            {[...(entries.data ?? [])].reverse().map((entry) => (
              <Entry key={entry.id} entry={entry} {...props} />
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

function Entry({ entry, ...props }: Props & { entry: ChangeEntry }) {
  const { t } = props;
  const lines = entry.plan
    ? planSummary(entry.plan.before, entry.plan.after)
    : [];
  // Older logs hold saves that changed nothing; there is nothing to show.
  if (lines.length === 0 && entry.tasks.length === 0) return null;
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
        const restorable =
          props.canEdit && change.from?.start && change.from.end;
        return (
          <span key={change.id} className="ksg-row">
            <span className="ksg-truncate">
              {props.titleOf(change.id, change.title)}
            </span>
            <span className="ksg-muted">
              {spanText(change.from)} → {spanText(change.to)}
            </span>
            {restorable && (
              <button
                type="button"
                className="ksg-icon"
                aria-label={t("history.restoreTask")}
                title={t("history.restoreTask")}
                onClick={() => props.onRestoreChange(change)}
              >
                <RotateCcw size={13} />
              </button>
            )}
          </span>
        );
      })}
    </li>
  );
}
