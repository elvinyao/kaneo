import { useState } from "react";

function read<T>(storageKey: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(storageKey);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

// Per-browser view preferences. The key names the user and workspace, and
// it can change after the first render (the signed-in user loads later), so
// the stored value is read again whenever it does.
export function useLocalSetting<T>(key: string, fallback: T) {
  const storageKey = `kaneo-sprint-gantt:${key}`;
  const [state, setState] = useState(() => ({
    key: storageKey,
    value: read(storageKey, fallback),
  }));
  const current =
    state.key === storageKey
      ? state
      : { key: storageKey, value: read(storageKey, fallback) };
  if (current !== state) setState(current);

  const update = (next: T) => {
    setState({ key: storageKey, value: next });
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Private mode or full storage: keep the in-memory value.
    }
  };
  return [current.value, update] as const;
}
