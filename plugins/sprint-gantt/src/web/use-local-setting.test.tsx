// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { useLocalSetting } from "./use-local-setting.js";

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

const KEY = "kaneo-sprint-gantt:";

describe("useLocalSetting", () => {
  it("reads, writes and re-reads when the key changes", () => {
    window.localStorage.setItem(`${KEY}u2:scale`, '"day"');
    const { result, rerender } = renderHook(
      ({ key }) => useLocalSetting(key, "week"),
      { initialProps: { key: "u1:scale" } },
    );
    expect(result.current[0]).toBe("week");
    act(() => result.current[1]("month"));
    expect(result.current[0]).toBe("month");
    expect(window.localStorage.getItem(`${KEY}u1:scale`)).toBe('"month"');

    rerender({ key: "u2:scale" });
    expect(result.current[0]).toBe("day");
  });

  it("falls back on a stored value it cannot read", () => {
    window.localStorage.setItem(`${KEY}x`, "{not json");
    const { result } = renderHook(() => useLocalSetting("x", true));
    expect(result.current[0]).toBe(true);
  });

  it("keeps the value for this visit when storage is full or blocked", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    const { result } = renderHook(() => useLocalSetting("x", false));
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
  });
});
