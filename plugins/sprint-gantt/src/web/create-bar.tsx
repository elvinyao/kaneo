import type { TranslateFunction } from "@kaneo/plugin-sdk/web";
import { type FormEvent, useState } from "react";
import { allItems, type Model } from "./model.js";
import type { NewWhere } from "./place-new.js";

export type NewTask = {
  title: string;
  where: NewWhere;
  kind: string | null;
  work: string | null;
  workdays: number;
  assigneeId: string | null;
};

type Props = {
  model: Model;
  kindOptions: readonly string[];
  workOptions: readonly string[];
  members: ReadonlyMap<string, string>;
  // The Sprint picked at first: the one running today, if any.
  sprintId: string | null;
  onCreate: (task: NewTask) => Promise<boolean>;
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

// Permanent inline bar for admins to add tasks rapidly. Submitting clears only
// the name so the next task keeps the same target, 種別, 作業 and assignee.
export function CreateBar(props: Props) {
  const { model, t } = props;
  const fallback = encode({ kind: "item", sprintId: props.sprintId });
  const [title, setTitle] = useState("");
  const [where, setWhere] = useState(fallback);
  const [kind, setKind] = useState(props.kindOptions[0] ?? "");
  const [work, setWork] = useState("");
  const [workdays, setWorkdays] = useState(3);
  const [assigneeId, setAssigneeId] = useState("");
  const [busy, setBusy] = useState(false);

  const valid = new Set([
    encode({ kind: "item", sprintId: null }),
    ...model.frames.map((f) => encode({ kind: "item", sprintId: f.id })),
    ...allItems(model).map((i) => encode({ kind: "kid", parentId: i.id })),
  ]);
  const picked = valid.has(where) ? where : fallback;
  const isKid = picked.startsWith("kid:");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    const ok = await props.onCreate({
      title: title.trim(),
      where: decode(picked),
      kind: isKid ? null : kind || null,
      work: work || null,
      workdays,
      assigneeId: assigneeId || null,
    });
    setBusy(false);
    if (ok) setTitle("");
  };

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="ksg-create-bar"
      aria-label={t("create.title")}
    >
      <input
        className="ksg-input ksg-create-name"
        aria-label={t("create.name")}
        placeholder={t("create.name")}
        maxLength={500}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <select
        className="ksg-input"
        aria-label={t("create.where")}
        value={picked}
        onChange={(e) => setWhere(e.target.value)}
      >
        {model.frames.map((f) => (
          <option key={f.id} value={encode({ kind: "item", sprintId: f.id })}>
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
      {props.kindOptions.length > 0 && !isKid && (
        <select
          className="ksg-input"
          aria-label={t("create.kind")}
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          {props.kindOptions.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      )}
      {props.workOptions.length > 0 && (
        <select
          className="ksg-input"
          aria-label={t("create.work")}
          value={work}
          onChange={(e) => setWork(e.target.value)}
        >
          <option value="">{t("create.work")}</option>
          {props.workOptions.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      )}
      <label className="ksg-create-days">
        <input
          className="ksg-input"
          type="number"
          min={1}
          max={250}
          aria-label={t("create.workdays")}
          value={workdays}
          onChange={(e) => setWorkdays(Math.max(1, Number(e.target.value)))}
        />
        <span className="ksg-muted">{t("create.daysUnit")}</span>
      </label>
      <select
        className="ksg-input"
        aria-label={t("create.assignee")}
        value={assigneeId}
        onChange={(e) => setAssigneeId(e.target.value)}
      >
        <option value="">{t("create.assignee")}</option>
        {[...props.members].map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
      <button
        type="submit"
        className="ksg-button ksg-button--primary"
        disabled={busy || !title.trim()}
      >
        {t("create.submit")}
      </button>
    </form>
  );
}
