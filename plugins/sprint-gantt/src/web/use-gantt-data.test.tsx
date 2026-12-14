// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { useGanttData } from "./use-gantt-data.js";
import {
  fakeHost,
  PROJECT,
  queryWrapper,
  task,
  WORKSPACE,
} from "./test-host.js";

describe("useGanttData", () => {
  it("waits for Kaneo's project before showing anything", async () => {
    fakeHost({ projectLoading: true });
    const { result } = renderHook(() => useGanttData(WORKSPACE, PROJECT), {
      wrapper: queryWrapper().wrapper,
    });
    await waitFor(() => expect(result.current.plan).toBeDefined());
    expect(result.current.isLoading).toBe(true);
    expect(result.current.columns).toEqual([]);
  });

  it("reads members, rights and holidays for the view", async () => {
    fakeHost({
      role: "owner",
      tasks: [task("a", "2026-12-14", "2026-12-18")],
      members: [{ id: "u1", name: "Tanaka" }],
    });
    const { result } = renderHook(() => useGanttData(WORKSPACE, PROJECT), {
      wrapper: queryWrapper().wrapper,
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.members.get("u1")).toBe("Tanaka");
    expect([result.current.canEdit, result.current.canAdmin]).toEqual([
      true,
      true,
    ]);
    expect(result.current.holidays).toEqual({ statutory: [], company: [] });
    expect(result.current.kindFieldId).toBeNull();
    expect(result.current.error).toBeNull();
  });
});
