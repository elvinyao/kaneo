import type { TranslateFunction } from "@kaneo/plugin-sdk/web";
import {
  ChevronLeft,
  ChevronRight,
  History,
  ListChecks,
  Palette,
  Plus,
  X,
} from "lucide-react";
import { useState } from "react";
import type { VersionMeta } from "../shared/history.js";
import type { Hide } from "./calendar.js";
import { day } from "./history-format.js";
import type { ViewScale } from "./scale.js";
import { VersionForm } from "./version-form.js";

const SCALES: ViewScale[] = ["day", "week", "month", "quarter"];

type Props = {
  view: ViewScale;
  onView: (view: ViewScale) => void;
  hide: Hide;
  onHide: (hide: Hide) => void;
  // Scrolls a screen back (-1) or on (1), or to today (null).
  onScroll: (delta: number | null) => void;
  // Editing controls; null when they do not apply.
  onAddSprint: (() => void) | null;
  outOfBounds: number;
  onPullBack: (() => void) | null;
  versions: readonly VersionMeta[];
  versionId: string | null;
  onSelectVersion: (id: string | null) => void;
  onSaveVersion: ((name: string) => Promise<void>) | null;
  onHistory: () => void;
  onStatusGroups: (() => void) | null;
  onColors: () => void;
  // Set while a past version is shown instead of today's plan.
  past: {
    name: string;
    onRestoreAll: (() => void) | null;
    onLeave: () => void;
  } | null;
  t: TranslateFunction;
};

export function Toolbar({ view, t, past, ...props }: Props) {
  const [saving, setSaving] = useState(false);
  const save = props.onSaveVersion;
  return (
    <div className="ksg-toolbar">
      <div className="ksg-segment" role="group" aria-label={t("toolbar.scale")}>
        {SCALES.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={view === s}
            className={view === s ? "ksg-active" : ""}
            onClick={() => props.onView(s)}
          >
            {t(`scale.${s}`)}
          </button>
        ))}
      </div>
      <div className="ksg-segment" role="group">
        <button
          type="button"
          className="ksg-icon"
          aria-label={t("toolbar.previous")}
          onClick={() => props.onScroll(-1)}
        >
          <ChevronLeft size={16} />
        </button>
        <button type="button" onClick={() => props.onScroll(null)}>
          {t("toolbar.today")}
        </button>
        <button
          type="button"
          className="ksg-icon"
          aria-label={t("toolbar.next")}
          onClick={() => props.onScroll(1)}
        >
          <ChevronRight size={16} />
        </button>
      </div>
      {view === "day" &&
        (["weekends", "holidays"] as const).map((key) => (
          <label key={key} className="ksg-check">
            <input
              type="checkbox"
              checked={props.hide[key]}
              onChange={(e) =>
                props.onHide({ ...props.hide, [key]: e.target.checked })
              }
            />
            {t(`toolbar.hide.${key}`)}
          </label>
        ))}
      <span className="ksg-spacer" />
      <select
        className="ksg-input ksg-version-select"
        aria-label={t("history.versions")}
        value={props.versionId ?? ""}
        onChange={(e) => {
          setSaving(false);
          props.onSelectVersion(e.target.value || null);
        }}
      >
        <option value="">{t("history.latest")}</option>
        {[...props.versions].reverse().map((v) => (
          <option key={v.id} value={v.id}>
            {v.name ?? day(v.id.slice("daily-".length))}
          </option>
        ))}
      </select>
      {past ? (
        <>
          <span className="ksg-past">{past.name}</span>
          {past.onRestoreAll && (
            <button type="button" onClick={past.onRestoreAll}>
              {t("history.restoreAll")}
            </button>
          )}
          <button
            type="button"
            className="ksg-icon"
            aria-label={t("history.leave")}
            title={t("history.leave")}
            onClick={past.onLeave}
          >
            <X size={16} />
          </button>
        </>
      ) : (
        <>
          {save && (
            <div className="ksg-popover-wrap">
              <button
                type="button"
                aria-expanded={saving}
                onClick={() => setSaving((open) => !open)}
              >
                {t("common.save")}
              </button>
              {saving && (
                <div
                  role="dialog"
                  aria-label={t("common.save")}
                  className="ksg-popover"
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setSaving(false);
                  }}
                >
                  <VersionForm
                    onSave={async (name) => {
                      await save(name);
                      setSaving(false);
                    }}
                    t={t}
                  />
                </div>
              )}
            </div>
          )}
          {props.onPullBack && props.outOfBounds > 0 && (
            <button
              type="button"
              className="ksg-alert"
              onClick={props.onPullBack}
            >
              {t("toolbar.pullBack", { count: props.outOfBounds })}
            </button>
          )}
          {props.onAddSprint && (
            <button type="button" onClick={props.onAddSprint}>
              <Plus size={14} aria-hidden="true" /> {t("toolbar.sprint")}
            </button>
          )}
          {props.onStatusGroups && (
            <button
              type="button"
              className="ksg-icon"
              aria-label={t("statusGroups.title")}
              title={t("statusGroups.title")}
              onClick={props.onStatusGroups}
            >
              <ListChecks size={16} />
            </button>
          )}
          <button
            type="button"
            className="ksg-icon"
            aria-label={t("colors.title")}
            title={t("colors.title")}
            onClick={props.onColors}
          >
            <Palette size={16} />
          </button>
          <button
            type="button"
            className="ksg-icon"
            aria-label={t("history.title")}
            title={t("history.title")}
            onClick={props.onHistory}
          >
            <History size={16} />
          </button>
        </>
      )}
    </div>
  );
}
