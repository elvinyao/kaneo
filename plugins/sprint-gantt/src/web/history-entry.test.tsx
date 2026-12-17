// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { emptyPlan } from "../shared/plan.js";
import { HistoryEntry } from "./history-entry.js";

afterEach(cleanup);

describe("HistoryEntry", () => {
  it("shows nothing for a plan save that changed nothing visible", () => {
    // Only the revision moved: grouping keeps the entry, but there is no
    // line to show for it.
    const { container } = render(
      <ul>
        <HistoryEntry
          entry={{
            id: "1",
            at: "2026-12-15T00:00:00.000Z",
            userId: null,
            reason: "plan",
            tasks: [],
            plan: { before: emptyPlan(), after: { ...emptyPlan(), rev: 2 } },
          }}
          canRestore
          present={() => true}
          notDrawn={() => null}
          titleOf={(_, saved) => saved}
          nameOf={() => ""}
          sprintName={() => ""}
          onRestore={vi.fn()}
          onRestoreParent={vi.fn()}
          onRestoreMove={vi.fn()}
          onUnarchive={vi.fn()}
          t={(key) => key}
        />
      </ul>,
    );
    expect(container.querySelector("li")).toBeNull();
  });
});
