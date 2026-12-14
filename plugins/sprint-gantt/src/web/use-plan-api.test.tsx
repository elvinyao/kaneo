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
    expect(await result.current.setOrder(["a", "b"])).toBe(true);
    await waitFor(() =>
      expect(client.getQueryData(planKey(PROJECT))).toMatchObject({
        rev: 1,
        order: ["a", "b"],
      }),
    );
    const saved = await host.server.call(
      "viewer",
      "GET",
      `/projects/${PROJECT}/plan`,
    );
    expect(saved.body.order).toEqual(["a", "b"]);
  });
});
