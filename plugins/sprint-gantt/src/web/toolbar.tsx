import type { TranslateFunction } from "@kaneo/plugin-sdk/web";
import {
  ChevronLeft,
  ChevronRight,
  History,
  Palette,
  Plus,
  X,
} from "lucide-react";
import type { ViewScale } from "./scale.js";

const SCALES: ViewScale[] = ["day", "week", "month", "quarter"];

type Props = {
  view: ViewScale;
  onView: (view: ViewScale) => void;
  hideOff: boolean;
  onHideOff: (hide: boolean) => void;
  onPage: (delta: number | null) => void;
  // Editing controls; null when they do not apply.
  onAddSprint: (() => void) | null;
  outOfBounds: number;
  onPullBack: (() => void) | null;
  onHistory: () => void;
  onStatusGroups: (() => void) | null;
  // Set while a past version is shown instead of today's plan.
  past: {
    name: string;
    onRestoreAll: (() => void) | null;
    onLeave: () => void;
  } | null;
  t: TranslateFunction;
};

export function Toolbar({ view, t, past, ...props }: Props) {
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
          onClick={() => props.onPage(-1)}
        >
          <ChevronLeft size={16} />
        </button>
        <button type="button" onClick={() => props.onPage(null)}>
          {t("toolbar.today")}
        </button>
        <button
          type="button"
          className="ksg-icon"
          aria-label={t("toolbar.next")}
          onClick={() => props.onPage(1)}
        >
          <ChevronRight size={16} />
        </button>
      </div>
      {view === "day" && (
        <label className="ksg-check">
          <input
            type="checkbox"
            checked={props.hideOff}
            onChange={(e) => props.onHideOff(e.target.checked)}
          />
          {t("toolbar.hideOff")}
        </label>
      )}
      <span className="ksg-spacer" />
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
              <Palette size={16} />
            </button>
          )}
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
