// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import {
  fakeHost,
  type Host,
  PROJECT,
  queryWrapper,
  subtask,
  task,
} from "./test-host.js";
import { useParentWriter } from "./use-parent-writer.js";

const P = `/projects/${PROJECT}`;
const log = async (host: Host) =>
  (
    await host.server.call(
      "viewer",
      "GET",
      `${P}/history/${new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" })}`,
    )
  ).body;

function mount() {
  return renderHook(() => useParentWriter(PROJECT), {
    wrapper: queryWrapper().wrapper,
  });
}

describe("useParentWriter", () => {
  it("links a top-level task under a parent, copies 種別 when different, and logs", async () => {
    const host = fakeHost({
      kinds: { p: "テーマ", q: "一時タスク", same: "テーマ" },
    });
    const { result } = mount();
    const ok = await result.current(
      [
        { id: "q", title: "Q", from: null, to: { id: "p", title: "P" } },
        { id: "same", title: "S", from: null, to: { id: "p", title: "P" } },
      ],
      {
        relations: [...host.relations],
        kindFieldId: "kind",
        kinds: host.kinds,
      },
    );
    expect(ok).toBe(true);
    expect(host.relations).toEqual([subtask("p", "q"), subtask("p", "same")]);
    expect(host.kinds.get("q")).toBe("テーマ");
    expect(host.kinds.get("same")).toBe("テーマ");
    expect(await log(host)).toHaveLength(1);
    expect((await log(host))[0].parents).toHaveLength(2);
  });

  it("moves a sub-task to another parent or back to top level (keeping 種別)", async () => {
    const host = fakeHost({
      relations: [subtask("p1", "k1"), subtask("p1", "k2")],
      kinds: { p1: "テーマ", p2: "一時タスク", k1: "テーマ", k2: "テーマ" },
    });
    const { result } = mount();
    const ok = await result.current(
      [
        {
          id: "k1",
          title: "K1",
          from: { id: "p1", title: "P1" },
          to: { id: "p2", title: "P2" },
        },
        {
          id: "k2",
          title: "K2",
          from: { id: "p1", title: "P1" },
          to: null,
        },
      ],
      {
        relations: [...host.relations],
        kindFieldId: "kind",
        kinds: host.kinds,
      },
    );
    expect(ok).toBe(true);
    expect(host.relations).toEqual([subtask("p2", "k1")]);
    expect(host.kinds.get("k1")).toBe("一時タスク");
    expect(host.kinds.get("k2")).toBe("テーマ");
  });

  it("drops the parent a task has in Kaneo even when the move says it had none", async () => {
    // The gantt drew k on its own, its parent filtered out.
    const host = fakeHost({ relations: [subtask("p", "k")] });
    const ok = await mount().result.current(
      [{ id: "k", title: "K", from: null, to: { id: "p2", title: "P2" } }],
      { relations: [...host.relations], kindFieldId: null, kinds: new Map() },
    );
    expect(ok).toBe(true);
    expect(host.relations.filter((r) => r.targetTaskId === "k")).toEqual([
      subtask("p2", "k"),
    ]);
    expect((await log(host))[0].parents[0].from.id).toBe("p");
  });

  it("leaves only the new parent of a task that had two, and logs the parents by name", async () => {
    const host = fakeHost({
      tasks: [task("p", null, null, { title: "Hidden parent" })],
      relations: [subtask("p1", "k1"), subtask("p3", "k1"), subtask("p", "k2")],
    });
    const ok = await mount().result.current(
      [
        {
          id: "k1",
          title: "K1",
          from: { id: "p1", title: "P1" },
          to: { id: "p2", title: "P2" },
        },
        { id: "k2", title: "K2", from: null, to: { id: "p2", title: "P2" } },
      ],
      { relations: [...host.relations], kindFieldId: null, kinds: new Map() },
    );
    expect(ok).toBe(true);
    expect(host.relations).toEqual([subtask("p2", "k1"), subtask("p2", "k2")]);
    expect((await log(host))[0].parents).toEqual([
      {
        id: "k1",
        title: "K1",
        from: { id: "p1", title: "P1" },
        to: { id: "p2", title: "P2" },
      },
      {
        id: "k2",
        title: "K2",
        from: { id: "p", title: "Hidden parent" },
        to: { id: "p2", title: "P2" },
      },
    ]);
  });

  it("logs the parent it dropped when the delete of a second parent fails", async () => {
    const host = fakeHost({
      relations: [subtask("p1", "k1"), subtask("p3", "k1")],
    });
    host.fail("DELETE /task-relation/rel:p3:k1");
    const ok = await mount().result.current(
      [
        {
          id: "k1",
          title: "K1",
          from: { id: "p1", title: "P1" },
          to: { id: "p2", title: "P2" },
        },
      ],
      { relations: [...host.relations], kindFieldId: null, kinds: new Map() },
    );
    expect(ok).toBe(false);
    expect(host.relations).toEqual([subtask("p3", "k1")]);
    expect((await log(host))[0].parents).toEqual([
      { id: "k1", title: "K1", from: { id: "p1", title: "P1" }, to: null },
    ]);
  });

  it("reports failure when deleting or creating a link fails, logging only real moves", async () => {
    const host = fakeHost({ relations: [subtask("p1", "k1")] });
    host.fail("DELETE /task-relation/rel:p1:k1");
    const { result } = mount();
    expect(
      await result.current(
        [{ id: "k1", title: "K1", from: { id: "p1", title: "P1" }, to: null }],
        { relations: [...host.relations], kindFieldId: null, kinds: new Map() },
      ),
    ).toBe(false);
    expect(host.relations).toEqual([subtask("p1", "k1")]);
    expect(await log(host)).toEqual([]);
    expect(host.toast.error).toHaveBeenCalledWith(
      "Could not save the change. Try again.",
    );

    // Reparent: delete succeeds, create fails -> logs the move to top level.
    const mid = fakeHost({ relations: [subtask("p1", "k1")] });
    mid.fail("POST /task-relation");
    expect(
      await mount().result.current(
        [
          {
            id: "k1",
            title: "K1",
            from: { id: "p1", title: "P1" },
            to: { id: "p2", title: "P2" },
          },
          // Top-level -> kid failing on POST changed nothing: not logged.
          { id: "q", title: "Q", from: null, to: { id: "p2", title: "P2" } },
        ],
        { relations: [...mid.relations], kindFieldId: null, kinds: new Map() },
      ),
    ).toBe(false);
    expect(mid.relations).toEqual([]);
    expect((await log(mid))[0].parents).toEqual([
      { id: "k1", title: "K1", from: { id: "p1", title: "P1" }, to: null },
    ]);
  });

  it("toasts when copying 種別 or recording history fails", async () => {
    const host = fakeHost({ kinds: { p: "テーマ", q: "一時タスク" } });
    host.fail("PUT /custom-field/value");
    host.fail(`POST ${P}/history`);
    expect(
      await mount().result.current(
        [{ id: "q", title: "Q", from: null, to: { id: "p", title: "P" } }],
        { relations: [], kindFieldId: "kind", kinds: host.kinds },
      ),
    ).toBe(false);
    expect(host.toast.error).toHaveBeenCalledWith(
      "Could not save the change. Try again.",
    );
    expect(host.toast.error).toHaveBeenCalledWith(
      "Saved, but the change was not added to history.",
    );
  });
});
