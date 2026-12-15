import type { TranslateFunction } from "@kaneo/plugin-sdk/web";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { allItems, type Model } from "./model.js";
import type { NewWhere } from "./place-new.js";

export type NewTask = {
  title: string;
  where: NewWhere;
  work: string | null;
  workdays: number;
  assigneeId: string | null;
};

type Props = {
  model: Model;
  workOptions: readonly string[];
  members: ReadonlyMap<string, string>;
  // The Sprint picked at first: the one running today, if any.
  sprintId: string | null;
  onCreate: (task: NewTask) => Promise<boolean>;
  onClose: () => void;
  t: TranslateFunction;
};

// "item:<sprint id>" (empty: below every Sprint) or "kid:<parent id>".
const encode = (where: NewWhere) =>
  where.kind === "item"
    ? `item:${where.sprintId ?? ""}`
    : `kid:${where.parentId}`;
const decode = (value: string): NewWhere => {
  const [kind, id = ""] = value.split(/:(.*)/s);
  return kind === "kid"
    ? { kind: "kid", parentId: id }
    : { kind: "item", sprintId: id || null };
};

// The toolbar form for a new task; it finds a free row for it.
export function CreateDialog(props: Props) {
  const { model, t } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState("");
  const [where, setWhere] = useState(
    encode({ kind: "item", sprintId: props.sprintId }),
  );
  const [work, setWork] = useState("");
  const [workdays, setWorkdays] = useState(1);
  const [assigneeId, setAssigneeId] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const ok = await props.onCreate({
      title: title.trim(),
      where: decode(where),
      work: work || null,
      workdays,
      assigneeId: assigneeId || null,
    });
    setBusy(false);
    if (ok) props.onClose();
  };

  return (
    <dialog
      ref={ref}
      className="ksg-dialog"
      onClose={props.onClose}
      aria-label={t("create.title")}
    >
      <form onSubmit={(e) => void submit(e)} className="ksg-form">
        <input
          className="ksg-input ksg-input--title"
          aria-label={t("create.name")}
          placeholder={t("create.name")}
          required
          maxLength={500}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <label className="ksg-row">
          <span className="ksg-label">{t("create.where")}</span>
          <select
            className="ksg-input ksg-grow"
            value={where}
            onChange={(e) => setWhere(e.target.value)}
          >
            {model.frames.map((f) => (
              <option
                key={f.id}
                value={encode({ kind: "item", sprintId: f.id })}
              >
                {f.name}
              </option>
            ))}
            <option value={encode({ kind: "item", sprintId: null })}>
              {t("create.noSprint")}
            </option>
            {allItems(model).map((item) => (
              <option
                key={item.id}
                value={encode({ kind: "kid", parentId: item.id })}
              >
                {t("create.under", { title: item.title })}
              </option>
            ))}
          </select>
        </label>
        <label className="ksg-row">
          <span className="ksg-label">{t("create.work")}</span>
          <select
            className="ksg-input ksg-grow"
            value={work}
            onChange={(e) => setWork(e.target.value)}
          >
            <option value="">—</option>
            {props.workOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <label className="ksg-row">
          <span className="ksg-label">{t("create.workdays")}</span>
          <input
            className="ksg-input"
            type="number"
            min={1}
            max={250}
            required
            value={workdays}
            onChange={(e) => setWorkdays(Math.max(1, Number(e.target.value)))}
          />
        </label>
        <label className="ksg-row">
          <span className="ksg-label">{t("create.assignee")}</span>
          <select
            className="ksg-input ksg-grow"
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
          >
            <option value="">—</option>
            {[...props.members].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <div className="ksg-actions">
          <span className="ksg-spacer" />
          <button type="button" className="ksg-button" onClick={props.onClose}>
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            className="ksg-button ksg-button--primary"
            disabled={busy || !title.trim()}
          >
            {t("create.submit")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
