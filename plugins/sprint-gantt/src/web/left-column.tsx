import type { TranslateFunction } from "@kaneo/plugin-sdk/web";
import {
  ChevronDown,
  ChevronRight,
  GripVertical,
  RotateCcw,
} from "lucide-react";
import { type PointerEvent, useState } from "react";
import { HEADER_HEIGHT, type Layout } from "./layout.js";
import type { Model } from "./model.js";
import type { Drop } from "./place-row.js";
import { dropAt } from "./row-drop.js";
import type { Kind } from "./timeline.js";

type Props = {
  layout: Layout;
  model: Model;
  canEdit: boolean;
  kindOf: (taskId: string) => Kind;
  expanded: ReadonlySet<string>;
  onToggleRow: (id: string) => void;
  onToggleSprint: (id: string) => void;
  onOpenTask: (id: string) => void;
  onEditSprint: ((id: string) => void) | null;
  onDropRow: (id: string, drop: Drop) => void;
  // While a past version is shown, for people who may restore tasks: the rows
  // whose dates differ from today, and how to put each back.
  restore: ReadonlyMap<string, () => void>;
  t: TranslateFunction;
};

type Dragging = { id: string; drop: (Drop & { lineY: number }) | null };

export function LeftColumn(props: Props) {
  const { layout, t } = props;
  const [dragging, setDragging] = useState<Dragging | null>(null);

  // The grip captures the pointer; its moves bubble up to the column.
  const grip = (id: string) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging({ id, drop: null });
    },
  });
  const column = {
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      if (!dragging) return;
      const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
      setDragging({ ...dragging, drop: dropAt(layout, props.model, y) });
    },
    onPointerUp: () => {
      if (dragging?.drop) props.onDropRow(dragging.id, dragging.drop);
      setDragging(null);
    },
    onPointerCancel: () => setDragging(null),
  };
  const restore = (id: string) => {
    const run = props.restore.get(id);
    return (
      run && (
        <button
          type="button"
          className="ksg-icon"
          aria-label={t("history.restoreTask")}
          title={t("history.restoreTask")}
          onClick={run}
        >
          <RotateCcw size={13} />
        </button>
      )
    );
  };

  return (
    <div className="ksg-left" style={{ height: layout.height }} {...column}>
      <div className="ksg-left-header" style={{ height: HEADER_HEIGHT }} />
      {layout.rows.map((row) => {
        const style = { top: row.y, height: row.h };
        switch (row.kind) {
          case "frame": {
            const { frame, collapsed } = row;
            return (
              <div key={frame.id} className="ksg-left-group" style={style}>
                <button
                  type="button"
                  className="ksg-icon"
                  aria-expanded={!collapsed}
                  aria-label={frame.name}
                  onClick={() => props.onToggleSprint(frame.id)}
                >
                  {collapsed ? (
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
            );
          }
          case "divider":
            return (
              <div key="divider" className="ksg-left-divider" style={style} />
            );
          case "blank":
            return null;
          case "kid":
            return (
              <div key={row.kid.id} className="ksg-left-kid" style={style}>
                <button
                  type="button"
                  className="ksg-link ksg-truncate"
                  onClick={() => props.onOpenTask(row.kid.id)}
                >
                  {row.kid.title}
                </button>
                {restore(row.kid.id)}
              </div>
            );
          case "item": {
            const { item } = row;
            const kind = props.kindOf(item.id);
            const open = props.expanded.has(item.id);
            return (
              <div
                key={item.id}
                className={`ksg-left-item${dragging?.id === item.id ? " ksg-dragging" : ""}`}
                style={style}
              >
                {props.canEdit && (
                  <button
                    type="button"
                    className="ksg-icon ksg-grip"
                    aria-label={t("rows.move", { title: item.title })}
                    {...grip(item.id)}
                  >
                    <GripVertical size={14} />
                  </button>
                )}
                {item.kids.length > 0 ? (
                  <button
                    type="button"
                    className="ksg-icon"
                    aria-expanded={open}
                    aria-label={item.title}
                    onClick={() => props.onToggleRow(item.id)}
                  >
                    {open ? (
                      <ChevronDown size={14} />
                    ) : (
                      <ChevronRight size={14} />
                    )}
                  </button>
                ) : (
                  <span className="ksg-icon-space" />
                )}
                <span
                  className={`ksg-kind ksg-kind--${kind}`}
                  title={t(`kind.${kind}`)}
                />
                <button
                  type="button"
                  className="ksg-link ksg-truncate"
                  onClick={() => props.onOpenTask(item.id)}
                >
                  {item.title}
                </button>
                {restore(item.id)}
              </div>
            );
          }
        }
      })}
      {dragging?.drop && (
        <div className="ksg-drop-line" style={{ top: dragging.drop.lineY }} />
      )}
    </div>
  );
}
