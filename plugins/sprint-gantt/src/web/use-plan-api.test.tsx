// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { planKey } from "./use-gantt-data.js";
import { usePlanApi } from "./use-plan-api.js";
import { fakeHost, PROJECT, queryWrapper } from "./test-host.js";

describe("usePlanApi", () => {
  it("sends revision 0 before any plan is loaded, and keeps the answer", async () => {
    const host = fakeHost();
    const { client, wrapper } = queryWrapper();
    const { result } = renderHook(() => usePlanApi(PROJECT), { wrapper });
    const arrangement = { membership: {}, rows: { a: 1, b: 0 }, lanes: {} };
    expect(await result.current.setArrangement(() => arrangement)).toBe(true);
    await waitFor(() =>
      expect(client.getQueryData(planKey(PROJECT))).toMatchObject({
        rev: 1,
        rows: { a: 1, b: 0 },
      }),
    );
    expect(await result.current.setWorkColors({ 調査: "#123456" })).toBe(true);
    const saved = await host.server.call(
      "viewer",
      "GET",
      `/projects/${PROJECT}/plan`,
    );
    expect(saved.body).toMatchObject({
      rows: { a: 1, b: 0 },
      workColors: { 調査: "#123456" },
    });
  });
});
