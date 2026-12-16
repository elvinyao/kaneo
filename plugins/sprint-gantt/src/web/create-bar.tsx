import type { TranslateFunction } from "@kaneo/plugin-sdk/web";
import { type FormEvent, useEffect, useState } from "react";
import type { Model } from "./model.js";
import { PlacePicker, type PlaceOption } from "./place-picker.js";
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
  // The task selected on the gantt: new tasks go under it (or beside it,
  // under its parent, when it is a sub-task).
  selectedId: string | null;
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

// The working days typed so far: empty while being retyped, 1 to 250 once used.
const daysOf = (typed: string) =>
  Math.min(Math.max(Math.trunc(Number(typed)) || 1, 1), 250);

// Permanent inline bar for admins to add tasks rapidly. Submitting clears only
// the name so the next task keeps the same target, 種別, 作業 and assignee.
export function CreateBar(props: Props) {
  const { model, t } = props;
  const fallback = encode({ kind: "item", sprintId: props.sprintId });
  const [title, setTitle] = useState("");
  // The place picked in the list, and the one the selected task suggests,
  // which wins only while that task stays selected.
  const [chosen, setChosen] = useState(fallback);
  const [suggested, setSuggested] = useState<string | null>(null);
  const [kind, setKind] = useState(props.kindOptions[0] ?? "");
  const [work, setWork] = useState("");
  const [days, setDays] = useState("3");
  const [assigneeId, setAssigneeId] = useState("");
  const [busy, setBusy] = useState(false);

  // Each Sprint, then its tasks to put a sub-task under; the same below
  // every Sprint.
  const options: PlaceOption[] = [
    ...model.frames.map((f) => ({ group: f.name, items: f.items, id: f.id })),
    { group: t("create.noSprint"), items: model.loose, id: null },
  ].flatMap(({ group, items, id }) => [
    {
      group,
      value: encode({ kind: "item", sprintId: id }),
      label: id ? t("create.inSprint", { name: group }) : group,
    },
    ...items.map((item) => ({
      group,
      value: encode({ kind: "kid", parentId: item.id }),
      label: t("create.under", { title: item.title }),
    })),
  ]);
  const where = suggested ?? chosen;
  const picked = options.some((o) => o.value === where) ? where : fallback;
  const isKid = picked.startsWith("kid:");

  // Selecting a task on the gantt aims the next task at it; deselecting
  // goes back to the place picked in the list.
  useEffect(() => {
    const item = [...model.frames.flatMap((f) => f.items), ...model.loose].find(
      (i) =>
        i.id === props.selectedId ||
        i.kids.some((k) => k.id === props.selectedId),
    );
    setSuggested(item ? encode({ kind: "kid", parentId: item.id }) : null);
    // The model is read only when the selection changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.selectedId]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    const ok = await props.onCreate({
      title: title.trim(),
      where: decode(picked),
      kind: isKid ? null : kind || null,
      work: work || null,
      workdays: daysOf(days),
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
      <PlacePicker
        label={t("create.where")}
        searchLabel={t("create.search")}
        noMatch={t("create.noMatch")}
        value={picked}
        options={options}
        onChange={(value) => {
          setChosen(value);
          setSuggested(null);
        }}
      />
      {props.kindOptions.length > 0 && !isKid && (
        <select
          className="ksg-input"
          aria-label={t("create.kind")}
          title={t("create.kind")}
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
          title={t("create.work")}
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
          title={t("create.workdays")}
          value={days}
          onChange={(e) => setDays(e.target.value)}
          onBlur={() => setDays(String(daysOf(days)))}
        />
        <span className="ksg-muted">{t("create.daysUnit")}</span>
      </label>
      <select
        className="ksg-input"
        aria-label={t("create.assignee")}
        title={t("create.assignee")}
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
