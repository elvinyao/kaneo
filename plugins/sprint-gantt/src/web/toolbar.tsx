import type { TranslateFunction } from "@kaneo/plugin-sdk/web";
import type { ViewScale } from "./scale.js";

const SCALES: ViewScale[] = ["day", "week", "month", "quarter"];

type Props = {
  view: ViewScale;
  onView: (view: ViewScale) => void;
  hideOff: boolean;
  onHideOff: (hide: boolean) => void;
  onPage: (delta: number | null) => void;
  canEdit: boolean;
  onAddSprint: () => void;
  notices: string[];
  t: TranslateFunction;
};

export function Toolbar({ view, t, ...props }: Props) {
  return (
    <div className="ksg-toolbar">
      <div className="ksg-segment" role="group">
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
        <button type="button" onClick={() => props.onPage(-1)}>
          {t("toolbar.previous")}
        </button>
        <button type="button" onClick={() => props.onPage(null)}>
          {t("toolbar.today")}
        </button>
        <button type="button" onClick={() => props.onPage(1)}>
          {t("toolbar.next")}
        </button>
      </div>
      <label className="ksg-check">
        <input
          type="checkbox"
          checked={props.hideOff}
          onChange={(e) => props.onHideOff(e.target.checked)}
        />
        {t("toolbar.hideOff")}
        {view !== "day" && (
          <span className="ksg-muted">（{t("toolbar.hideOffDayOnly")}）</span>
        )}
      </label>
      {props.canEdit ? (
        <button type="button" onClick={props.onAddSprint}>
          {t("toolbar.addSprint")}
        </button>
      ) : (
        <span className="ksg-muted">{t("notice.readOnly")}</span>
      )}
      {props.notices.map((n) => (
        <span key={n} className="ksg-notice">
          {n}
        </span>
      ))}
    </div>
  );
}
