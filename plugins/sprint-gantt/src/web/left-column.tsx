import type { TranslateFunction } from "@kaneo/plugin-sdk/web";
import {
  ChevronDown,
  ChevronRight,
  GripVertical,
  RotateCcw,
} from "lucide-react";
import { Fragment, type PointerEvent, type ReactNode, useState } from "react";
import type { Place, Target } from "./edit.js";
import { GROUP_ROW_HEIGHT, HEADER_HEIGHT, type Layout } from "./layout.js";
import {
  type Dragged,
  headHeight,
  type LeftDrop,
  laneRows,
  leftDrop,
} from "./left-drop.js";
import type { Bar, Item } from "./model.js";

type Props = {
  layout: Layout;
  workdays: (bar: Bar) => number;
  // Sprints and tasks whose rows are folded (both start expanded).
  collapsed: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onOpenTask: (id: string) => void;
  onEditSprint: ((id: string) => void) | null;
  // For admins: move a task to a row, or into a box as a sub-task.
  onMove: ((target: Target, place: Place) => void) | null;
  // While a past version is shown, for people who may restore tasks: the
  // tasks whose dates differ from today, and how to put some back.
  restorable: ReadonlySet<string>;
  onRestore: (ids: string[]) => void;
  t: TranslateFunction;
};

type Dragging = { dragged: Dragged; drop: LeftDrop | null };

// One row per task: name, assignee and 工数. An open task lists its box's
// lanes under it, the sub-tasks sharing a lane joined by ／. Admins drag a
// task by its grip to another row, or onto a task to make it a sub-task.
export function LeftColumn(props: Props) {
  const { layout, t } = props;
  const [dragging, setDragging] = useState<Dragging | null>(null);
  const expanded = (id: string) => !props.collapsed.has(id);

  const grip = (dragged: Dragged, title: string) =>
    props.onMove && (
      <button
        type="button"
        className="ksg-icon ksg-grip"
        aria-label={t("left.move", { name: title })}
        title={t("left.move", { name: title })}
        onPointerDown={(e: PointerEvent<HTMLButtonElement>) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging({ dragged, drop: null });
        }}
      >
        <GripVertical size={13} />
      </button>
    );
  // The grip captures the pointer; its moves bubble up to the column.
  const column = {
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      if (!dragging) return;
      const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
      const drop = leftDrop(layout, y, dragging.dragged, expanded);
      setDragging({ ...dragging, drop });
    },
    onPointerUp: () => {
      const drop = dragging?.drop;
      if (dragging && drop) {
        const { id, kind } = dragging.dragged;
        props.onMove?.({ kind, id }, drop.place);
      }
      setDragging(null);
    },
    onPointerCancel: () => setDragging(null),
  };

  const link = (bar: Bar) => (
    <button
      type="button"
      className="ksg-link ksg-truncate"
      onClick={() => props.onOpenTask(bar.id)}
    >
      {bar.title}
    </button>
  );
  const joined = (bars: Bar[], part: (bar: Bar) => ReactNode) =>
    bars.map((bar, i) => (
      <Fragment key={bar.id}>
        {i > 0 && <span className="ksg-muted">／</span>}
        {part(bar)}
      </Fragment>
    ));
  const restore = (ids: string[]) => {
    const back = ids.filter((id) => props.restorable.has(id));
    return (
      back.length > 0 && (
        <button
          type="button"
          className="ksg-icon"
          aria-label={t("history.restoreTask")}
          title={t("history.restoreTask")}
          onClick={() => props.onRestore(back)}
        >
          <RotateCcw size={13} />
        </button>
      )
    );
  };

  const lanes = (item: Item, top: number) => {
    const box = layout.boxes.find((b) => b.item.id === item.id);
    if (!box?.lanes || !expanded(item.id)) return null;
    return laneRows(box, item.lanes).map(({ lane, top: y, height }) => {
      const kids = item.kids.filter((k) => k.lane === lane);
      return (
        <div
          key={`${item.id}:${lane}`}
          className="ksg-left-kid"
          style={{ top: y - top, height }}
        >
          <span className="ksg-grow ksg-kid-list">
            {joined(kids, (kid) => (
              <span className="ksg-kid-name">
                {grip(
                  {
                    id: kid.id,
                    kind: "kid",
                    hasKids: false,
                    frameId: null,
                    row: 0,
                  },
                  kid.title,
                )}
                {link(kid)}
              </span>
            ))}
          </span>
          <span className="ksg-col-who ksg-truncate">
            {joined(kids, (k) => k.assigneeName ?? "—")}
          </span>
          <span className="ksg-col-days ksg-truncate">
            {joined(kids, (k) => props.workdays(k))}
          </span>
        </div>
      );
    });
  };

  const mark = dragging?.drop?.mark;
  return (
    <div className="ksg-left" style={{ height: layout.height }} {...column}>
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
                  onClick={() => props.onToggle(frame.id)}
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
              const { item } = band;
              if (!item) return null;
              const box = layout.boxes.find((b) => b.item.id === item.id);
              const open = expanded(item.id);
              return (
                <div
                  key={item.id}
                  className="ksg-left-item"
                  style={{ top: band.y, height: band.h }}
                >
                  <div
                    className="ksg-left-head"
                    style={{ height: headHeight(band, box) }}
                  >
                    {grip(
                      {
                        id: item.id,
                        kind: "item",
                        hasKids: item.kids.length > 0,
                        frameId: frame?.id ?? null,
                        row: item.row,
                      },
                      item.title,
                    )}
                    {item.kids.length > 0 ? (
                      <button
                        type="button"
                        className="ksg-icon"
                        aria-expanded={open}
                        aria-label={item.title}
                        onClick={() => props.onToggle(item.id)}
                      >
                        {open ? (
                          <ChevronDown size={14} />
                        ) : (
                          <ChevronRight size={14} />
                        )}
                      </button>
                    ) : (
                      <span className="ksg-chevron-space" />
                    )}
                    <span className="ksg-grow ksg-truncate">{link(item)}</span>
                    <span className="ksg-col-who ksg-truncate">
                      {item.assigneeName ?? "—"}
                    </span>
                    <span className="ksg-col-days">{props.workdays(item)}</span>
                    {restore([item.id, ...item.kids.map((k) => k.id)])}
                  </div>
                  {lanes(item, band.y)}
                </div>
              );
            })}
          </Fragment>
        );
      })}
      {layout.divider !== null && (
        <div className="ksg-left-divider" style={{ top: layout.divider }} />
      )}
      {mark &&
        ("line" in mark ? (
          <div className="ksg-drop-line" style={{ top: mark.line }} />
        ) : (
          <div
            className="ksg-drop-into"
            style={{ top: mark.top, height: mark.height }}
          />
        ))}
    </div>
  );
}
