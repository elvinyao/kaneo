import type { TranslateFunction } from "@kaneo/plugin-sdk/web";
import { ChevronDown, ChevronRight, RotateCcw } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { GROUP_ROW_HEIGHT, HEADER_HEIGHT, type Layout } from "./layout.js";
import type { Bar, Item } from "./model.js";

type Props = {
  layout: Layout;
  workdays: (bar: Bar) => number;
  onToggleSprint: (id: string) => void;
  onOpenTask: (id: string) => void;
  onEditSprint: ((id: string) => void) | null;
  // While a past version is shown, for people who may restore tasks: the
  // tasks whose dates differ from today, and how to put some back.
  restorable: ReadonlySet<string>;
  onRestore: (ids: string[]) => void;
  t: TranslateFunction;
};

// Name, assignee and 工数 of each row; tasks sharing a row are joined by ／.
export function LeftColumn(props: Props) {
  const { layout, t } = props;
  const joined = (items: Item[], part: (item: Item) => ReactNode) =>
    items.map((item, i) => (
      <Fragment key={item.id}>
        {i > 0 && <span className="ksg-muted">／</span>}
        {part(item)}
      </Fragment>
    ));

  return (
    <div className="ksg-left" style={{ height: layout.height }}>
      <div className="ksg-left-header" style={{ height: HEADER_HEIGHT }}>
        <span className="ksg-grow">{t("columns.name")}</span>
        <span className="ksg-col-who">{t("columns.assignee")}</span>
        <span className="ksg-col-days">{t("columns.workdays")}</span>
      </div>
      {layout.groups.map((group) => {
        const { frame } = group;
        return (
          <Fragment key={frame?.id ?? "loose"}>
            {frame && group.headY !== null && (
              <div
                className="ksg-left-group"
                style={{ top: group.headY, height: GROUP_ROW_HEIGHT }}
              >
                <button
                  type="button"
                  className="ksg-icon"
                  aria-expanded={!group.collapsed}
                  aria-label={frame.name}
                  onClick={() => props.onToggleSprint(frame.id)}
                >
                  {group.collapsed ? (
                    <ChevronRight size={14} />
                  ) : (
                    <ChevronDown size={14} />
                  )}
                </button>
                {props.onEditSprint ? (
                  <button
                    type="button"
                    className="ksg-link ksg-truncate"
                    onClick={() => props.onEditSprint?.(frame.id)}
                  >
                    {frame.name}
                  </button>
                ) : (
                  <span className="ksg-truncate">{frame.name}</span>
                )}
              </div>
            )}
            {group.bands.map((band) => {
              if (band.items.length === 0) return null;
              const ids = band.items.flatMap((i) => [
                i.id,
                ...i.kids.map((k) => k.id),
              ]);
              const back = ids.filter((id) => props.restorable.has(id));
              return (
                <div
                  key={band.items[0]?.id}
                  className="ksg-left-item"
                  style={{ top: band.y, height: band.h }}
                >
                  <span className="ksg-grow ksg-truncate">
                    {joined(band.items, (item) => (
                      <button
                        type="button"
                        className="ksg-link"
                        onClick={() => props.onOpenTask(item.id)}
                      >
                        {item.title}
                      </button>
                    ))}
                  </span>
                  <span className="ksg-col-who ksg-truncate">
                    {joined(band.items, (i) => i.assigneeName ?? "—")}
                  </span>
                  <span className="ksg-col-days ksg-truncate">
                    {joined(band.items, (i) => props.workdays(i))}
                  </span>
                  {back.length > 0 && (
                    <button
                      type="button"
                      className="ksg-icon"
                      aria-label={t("history.restoreTask")}
                      title={t("history.restoreTask")}
                      onClick={() => props.onRestore(back)}
                    >
                      <RotateCcw size={13} />
                    </button>
                  )}
                </div>
              );
            })}
          </Fragment>
        );
      })}
      {layout.divider !== null && (
        <div className="ksg-left-divider" style={{ top: layout.divider }} />
      )}
    </div>
  );
}
