import type {
  PluginProjectColumn,
  TranslateFunction,
} from "@kaneo/plugin-sdk/web";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { STATUS_GROUPS, type StatusGroup } from "../shared/plan.js";
import { guessGroup } from "./status-group.js";

type Props = {
  columns: readonly PluginProjectColumn[];
  groups: Record<string, StatusGroup>;
  onSave: (groups: Record<string, StatusGroup>) => Promise<boolean>;
  onClose: () => void;
  t: TranslateFunction;
};

// Which bar colour each board column gets.
export function StatusGroupsDialog({
  columns,
  groups,
  onSave,
  onClose,
  t,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<Record<string, StatusGroup>>(() =>
    Object.fromEntries(
      columns.map((c) => [c.slug, groups[c.slug] ?? guessGroup(c)]),
    ),
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const ok = await onSave(draft);
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <dialog
      ref={ref}
      className="ksg-dialog"
      onClose={onClose}
      aria-label={t("statusGroups.title")}
    >
      <form onSubmit={(e) => void submit(e)} className="ksg-form">
        {columns.map((column) => (
          <label key={column.slug} className="ksg-row">
            <span className="ksg-truncate ksg-grow">{column.name}</span>
            <span
              className={`ksg-swatch ksg-bar--${draft[column.slug] ?? "todo"}`}
              aria-hidden="true"
            />
            <select
              className="ksg-input"
              value={draft[column.slug] ?? "todo"}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  [column.slug]: e.target.value as StatusGroup,
                })
              }
            >
              {STATUS_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {t(`statusGroups.${g}`)}
                </option>
              ))}
            </select>
          </label>
        ))}
        <div className="ksg-actions">
          <span className="ksg-spacer" />
          <button type="button" className="ksg-button" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            className="ksg-button ksg-button--primary"
            disabled={busy}
          >
            {t("common.save")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
