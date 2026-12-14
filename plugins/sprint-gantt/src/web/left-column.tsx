import type { TranslateFunction } from "@kaneo/plugin-sdk/web";
import type { Sprint } from "../shared/plan.js";
import { shortLabel } from "./day.js";
import { HEADER_HEIGHT, type Row } from "./layout.js";

type Props = {
  rows: Row[];
  height: number;
  sprints: Sprint[];
  canEdit: boolean;
  kindOf: (taskId: string) => "theme" | "adhoc" | "other";
  onOpen: (taskId: string) => void;
  onAssign: (taskId: string, sprintId: string | null) => void;
  onRename: (sprint: Sprint) => void;
  onRemove: (sprint: Sprint) => void;
  t: TranslateFunction;
};

export function LeftColumn(props: Props) {
  const { rows, t } = props;
  const sprintOf = (id: string) => props.sprints.find((s) => s.id === id);
  return (
    <div className="ksg-left" style={{ height: props.height }}>
      <div className="ksg-left-header" style={{ height: HEADER_HEIGHT }} />
      {rows.map((row) => {
        const style = { top: row.y, height: row.h };
        if (row.kind === "outside") {
          return (
            <div key="outside" className="ksg-left-group" style={style}>
              {t("rows.outsideSprints")}
            </div>
          );
        }
        if (row.kind === "frame") {
          const sprint = sprintOf(row.frame.id);
          return (
            <div key={row.frame.id} className="ksg-left-group" style={style}>
              <span className="ksg-truncate">{row.frame.name}</span>
              {props.canEdit && sprint && (
                <span className="ksg-left-actions">
                  <button type="button" onClick={() => props.onRename(sprint)}>
                    {t("sprint.rename")}
                  </button>
                  <button type="button" onClick={() => props.onRemove(sprint)}>
                    {t("sprint.remove")}
                  </button>
                </span>
              )}
            </div>
          );
        }
        const { item } = row;
        const kind = props.kindOf(item.id);
        return (
          <div key={item.id} className="ksg-left-item" style={style}>
            <button
              type="button"
              className="ksg-left-title"
              onClick={() => props.onOpen(item.id)}
            >
              <span className={`ksg-kind ksg-kind--${kind}`}>
                {t(`kind.${kind}`)}
              </span>
              <span className="ksg-truncate">{item.title}</span>
            </button>
            <div className="ksg-left-meta">
              <span className="ksg-truncate">
                {[
                  item.assigneeName,
                  `${shortLabel(item.start)}–${shortLabel(item.end)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {props.canEdit && (
                <select
                  aria-label={t("sprint.none")}
                  value={row.frame?.id ?? ""}
                  onChange={(e) =>
                    props.onAssign(item.id, e.target.value || null)
                  }
                >
                  <option value="">{t("sprint.none")}</option>
                  {props.sprints.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
