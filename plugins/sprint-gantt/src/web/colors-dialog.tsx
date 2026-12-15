import type { TranslateFunction } from "@kaneo/plugin-sdk/web";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { personColor, workColor } from "./colors.js";

type Props = {
  // 作業 options and their saved colours; only admins change them.
  workOptions: readonly string[];
  workColors: Readonly<Record<string, string>>;
  members: ReadonlyMap<string, string>;
  people: Readonly<Record<string, string>>;
  userId: string | null;
  canAdmin: boolean;
  onSaveWork: (colors: Record<string, string>) => Promise<boolean>;
  onSavePeople: (changes: { who: string; color: string }[]) => Promise<boolean>;
  onClose: () => void;
  t: TranslateFunction;
};

// Bar colours by 作業, and each person's colour. Everyone sets their own;
// admins set everyone's and the 作業 colours.
export function ColorsDialog(props: Props) {
  const { t } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const [work, setWork] = useState(() =>
    Object.fromEntries(
      props.workOptions.map((o) => [
        o,
        workColor(o, props.workOptions, props.workColors),
      ]),
    ),
  );
  const [people, setPeople] = useState(() =>
    Object.fromEntries(
      [...props.members.keys()].map((id) => [
        id,
        personColor(id, props.people),
      ]),
    ),
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const mayEdit = (id: string) => props.canAdmin || id === props.userId;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const changed = Object.entries(people)
      .filter(
        ([id, color]) => mayEdit(id) && color !== personColor(id, props.people),
      )
      .map(([id, color]) => ({ who: id === props.userId ? "me" : id, color }));
    const workChanged = props.workOptions.some(
      (o) => work[o] !== workColor(o, props.workOptions, props.workColors),
    );
    const results = await Promise.all([
      changed.length ? props.onSavePeople(changed) : true,
      props.canAdmin && workChanged ? props.onSaveWork(work) : true,
    ]);
    setBusy(false);
    if (results.every(Boolean)) props.onClose();
  };

  const swatch = (
    label: string,
    value: string,
    onChange: ((color: string) => void) | null,
  ) => (
    <label key={label} className="ksg-row">
      <span className="ksg-truncate ksg-grow">{label}</span>
      <input
        type="color"
        className="ksg-color"
        aria-label={label}
        value={value}
        disabled={!onChange}
        onChange={(e) => onChange?.(e.target.value)}
      />
    </label>
  );

  return (
    <dialog
      ref={ref}
      className="ksg-dialog"
      onClose={props.onClose}
      aria-label={t("colors.title")}
    >
      <form onSubmit={(e) => void submit(e)} className="ksg-form">
        {props.workOptions.length > 0 && (
          <section className="ksg-settings">
            <h3 className="ksg-heading">{t("colors.work")}</h3>
            {props.workOptions.map((o) =>
              swatch(
                o,
                work[o] as string,
                props.canAdmin ? (c) => setWork({ ...work, [o]: c }) : null,
              ),
            )}
          </section>
        )}
        <section className="ksg-settings">
          <h3 className="ksg-heading">{t("colors.people")}</h3>
          {[...props.members].map(([id, name]) =>
            swatch(
              name,
              people[id] as string,
              mayEdit(id) ? (c) => setPeople({ ...people, [id]: c }) : null,
            ),
          )}
        </section>
        <div className="ksg-actions">
          <span className="ksg-spacer" />
          <button type="button" className="ksg-button" onClick={props.onClose}>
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
