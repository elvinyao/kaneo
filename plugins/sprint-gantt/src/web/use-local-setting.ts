import { useState } from "react";

// Per-browser view preferences, keyed by workspace so teams do not mix.
export function useLocalSetting<T>(key: string, fallback: T) {
  const storageKey = `kaneo-sprint-gantt:${key}`;
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      return raw === null ? fallback : (JSON.parse(raw) as T);
    } catch {
      return fallback;
    }
  });
  const update = (next: T) => {
    setValue(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Private mode or full storage: keep the in-memory value.
    }
  };
  return [value, update] as const;
}
