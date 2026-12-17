import type { TranslateFunction } from "@kaneo/plugin-sdk/web";
import { workColor } from "./colors.js";
import type { useArchiveSelected } from "./use-archive-selected.js";
import type { GanttData } from "./use-gantt-data.js";

type Props = {
  data: Pick<GanttData, "work">;
  workColors: Readonly<Record<string, string>>;
  // Members and viewers see the plan but cannot change it here.
  viewOnly: boolean;
  archiving: ReturnType<typeof useArchiveSelected>;
  t: TranslateFunction;
};

// The line under the toolbar: the 作業 legend, the read-only hint, the task
// just archived with its undo, and the archive button for the selected task.
export function SubBar({ data, workColors, viewOnly, archiving, t }: Props) {
  const {
    archived,
    selected,
    selectedBar,
    selectedKids,
    confirmingArchive,
    setConfirmArchive,
    archive,
    unarchive,
  } = archiving;
  return (
    <div className="ksg-subbar">
      {data.work.options.length > 0 && (
        <div className="ksg-legend">
          {data.work.options.map((option) => (
            <span key={option}>
              <i
                style={{
                  background: workColor(option, data.work.options, workColors),
                }}
              />
              {option}
            </span>
          ))}
          <span>{t("colors.ownerLine")}</span>
        </div>
      )}
      <span className="ksg-spacer" />
      {viewOnly && (
        <span className="ksg-muted ksg-view-only">{t("view.readOnly")}</span>
      )}
      {archived && !selected && (
        <span className="ksg-row ksg-archived">
          <span className="ksg-muted ksg-truncate">
            {t("archive.done", { name: archived.title })}
          </span>
          <button
            type="button"
            className="ksg-button"
            onClick={() => unarchive(archived)}
          >
            {t("archive.undo")}
          </button>
        </span>
      )}
      {selectedBar && (
        <button
          type="button"
          className={`ksg-button${confirmingArchive ? " ksg-button--danger" : ""}`}
          onClick={() => {
            if (!confirmingArchive) {
              setConfirmArchive(selectedBar.id);
              return;
            }
            void archive(selectedBar.id, selectedBar.title);
          }}
        >
          {confirmingArchive
            ? t(
                selectedKids > 0
                  ? "archive.confirmWithKids"
                  : "archive.confirm",
                { name: selectedBar.title, count: selectedKids },
              )
            : t("archive.selected")}
        </button>
      )}
    </div>
  );
}
