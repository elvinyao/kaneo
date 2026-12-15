import type { TranslateFunction } from "@kaneo/plugin-sdk/web";
import { type FormEvent, useState } from "react";

type Props = {
  onSave: (name: string) => Promise<void>;
  t: TranslateFunction;
};

// Saves the gantt as it is now under a name.
export function VersionForm({ onSave, t }: Props) {
  const [name, setName] = useState("");
  const trimmed = name.trim();
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!trimmed) return;
    await onSave(trimmed);
    setName("");
  };
  return (
    <form onSubmit={(e) => void save(e)} className="ksg-row">
      <input
        className="ksg-input ksg-grow"
        placeholder={t("history.versionName")}
        aria-label={t("history.versionName")}
        value={name}
        maxLength={100}
        onChange={(e) => setName(e.target.value)}
      />
      <button type="submit" className="ksg-button" disabled={!trimmed}>
        {t("common.save")}
      </button>
    </form>
  );
}
