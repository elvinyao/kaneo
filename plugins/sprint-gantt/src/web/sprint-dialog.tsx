import type { TranslateFunction } from "@kaneo/plugin-sdk/web";
import { type FormEvent, useEffect, useRef, useState } from "react";
import type { Sprint } from "../shared/plan.js";

type Fields = { name: string; start: string; end: string };

type Props = {
  // An existing Sprint, or the defaults for a new one.
  sprint: Sprint | (Fields & { id?: undefined });
  onSave: (fields: Fields) => Promise<boolean>;
  onDelete: (() => Promise<boolean>) | null;
  onClose: () => void;
  t: TranslateFunction;
};

export function SprintDialog({ sprint, onSave, onDelete, onClose, t }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [fields, setFields] = useState<Fields>({
    name: sprint.name,
    start: sprint.start,
    end: sprint.end,
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const valid =
    fields.name.trim() !== "" &&
    fields.start !== "" &&
    fields.start <= fields.end;
  const run = async (action: () => Promise<boolean>) => {
    setBusy(true);
    const ok = await action();
    setBusy(false);
    if (ok) onClose();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid) void run(() => onSave({ ...fields, name: fields.name.trim() }));
  };
  const set = (key: keyof Fields) => (e: { target: { value: string } }) =>
    setFields({ ...fields, [key]: e.target.value });

  return (
    <dialog
      ref={ref}
      className="ksg-dialog"
      onClose={onClose}
      aria-label={t("sprint.dialog")}
    >
      <form onSubmit={submit} className="ksg-form">
        <input
          className="ksg-input ksg-input--title"
          aria-label={t("sprint.name")}
          placeholder={t("sprint.name")}
          value={fields.name}
          onChange={set("name")}
          maxLength={100}
          required
        />
        <div className="ksg-range">
          <input
            type="date"
            className="ksg-input"
            aria-label={t("sprint.start")}
            value={fields.start}
            onChange={set("start")}
            required
          />
          <span aria-hidden="true">–</span>
          <input
            type="date"
            className="ksg-input"
            aria-label={t("sprint.end")}
            value={fields.end}
            min={fields.start}
            onChange={set("end")}
            required
          />
        </div>
        <div className="ksg-actions">
          {onDelete && (
            <button
              type="button"
              className={`ksg-button${confirmDelete ? " ksg-button--danger" : ""}`}
              disabled={busy}
              onClick={() =>
                confirmDelete ? void run(onDelete) : setConfirmDelete(true)
              }
            >
              {confirmDelete ? t("sprint.confirmRemove") : t("sprint.remove")}
            </button>
          )}
          <span className="ksg-spacer" />
          <button type="button" className="ksg-button" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            className="ksg-button ksg-button--primary"
            disabled={!valid || busy}
          >
            {t("common.save")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
