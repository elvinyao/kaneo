import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import type { ChangeEntry } from "../shared/history.js";
import { fakeKaneo, WORKSPACE } from "./fake-kaneo.js";
import { historyStore } from "./history-store.js";

// Tokyo day 2026-12-15 runs from 2026-12-14T15:00Z to 2026-12-15T14:59Z.
const DAY = "2026-12-15";

let k: ReturnType<typeof fakeKaneo>;
const store = () => historyStore(k.kaneo, WORKSPACE, "user-member");
const pad = (n: number, width = 2) => String(n).padStart(width, "0");

// Stores an entry the way log() keys it, without going through log().
async function seed(at: string, n: number, day = DAY) {
  const id = `${at}-${pad(n, 8)}`;
  const entry: ChangeEntry = {
    id,
    at,
    userId: "user-member",
    reason: "drag",
    tasks: [
      {
        id: `old-${n}`,
        title: "Old",
        from: { start: "2026-12-01", end: "2026-12-02" },
        to: { start: "2026-12-02", end: "2026-12-03" },
      },
    ],
  };
  await k.storage.set(`log:p1:${day}:${id}`, entry);
}

// `count` entries within one UTC hour, spread over minutes and seconds.
async function seedHour(hour: string, count: number, from = 0) {
  for (let i = 0; i < count; i++) {
    await seed(
      `${hour}:${pad(i % 60)}:${pad(Math.floor(i / 60))}.000Z`,
      from + i,
    );
  }
}

const span = (end: string) => ({ start: "2026-12-10", end });
const change = (end: string) => ({
  tasks: [{ id: "t1", title: "Task", from: span("2026-12-18"), to: span(end) }],
});
const at = (iso: string) => vi.setSystemTime(new Date(iso));

beforeEach(() => {
  k = fakeKaneo();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

const inTimeOrder = (entries: ChangeEntry[]) =>
  entries.every(
    (e, i) => i === 0 || (entries[i - 1] as ChangeEntry).at <= e.at,
  );

describe("reading a day with more than 1000 entries", () => {
  it("reads every entry of a Tokyo day spread over three UTC hours", async () => {
    await seedHour("2026-12-14T15", 500, 0);
    await seedHour("2026-12-15T00", 500, 500);
    await seedHour("2026-12-15T14", 500, 1000);
    const entries = await store().entries("p1", DAY);
    expect(entries).toHaveLength(1500);
    expect(new Set(entries.map((e) => e.id)).size).toBe(1500);
    expect(inTimeOrder(entries)).toBe(true);
    expect(entries[0]?.at).toBe("2026-12-14T15:00:00.000Z");
    expect(entries.at(-1)?.at.startsWith("2026-12-15T14:")).toBe(true);
  });

  it("reads 1001 entries in one UTC hour, spread over minutes", async () => {
    await seedHour("2026-12-15T03", 1001);
    const entries = await store().entries("p1", DAY);
    expect(entries).toHaveLength(1001);
    expect(inTimeOrder(entries)).toBe(true);
  });

  it("reads 1001 entries in one minute, spread over seconds", async () => {
    for (let i = 0; i < 1001; i++) {
      await seed(
        `2026-12-15T03:07:${pad(i % 60)}.${pad(Math.floor(i / 60), 3)}Z`,
        i,
      );
    }
    const entries = await store().entries("p1", DAY);
    expect(entries).toHaveLength(1001);
    expect(inTimeOrder(entries)).toBe(true);
  });

  it("keeps the first 1000 of one second's 1001 entries and warns once", async () => {
    const warn = vi.spyOn(k.kaneo.log, "warn");
    for (let i = 0; i < 1001; i++) {
      await seed(`2026-12-15T03:07:09.${pad(i % 1000, 3)}Z`, i);
    }
    const entries = await store().entries("p1", DAY);
    expect(entries).toHaveLength(1000);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  // Regression guard: passes today, and must keep passing.
  it("lists once when the day has fewer than 1000 entries", async () => {
    await seedHour("2026-12-15T03", 999);
    k.lists.length = 0;
    const entries = await store().entries("p1", DAY);
    expect(entries).toHaveLength(999);
    expect(k.lists).toHaveLength(1);
  });
});

describe("merging a gantt drag with Kaneo's due date event", () => {
  it("still drops the due date entry when 1000 older entries came first that day", async () => {
    await seedHour("2026-12-15T01", 1000);
    at("2026-12-15T04:59:30Z");
    const due = await store().log("p1", {
      reason: "dueDate",
      ...change("2026-12-19"),
    });
    expect(due).not.toBeNull();
    at("2026-12-15T05:00:00Z");
    await store().log("p1", { reason: "drag", ...change("2026-12-19") });
    expect(await k.storage.get(`log:p1:${DAY}:${due?.id}`)).toBeUndefined();
  });

  it("drops a due date entry logged just before Tokyo midnight", async () => {
    at("2026-12-15T14:59:30Z");
    const due = await store().log("p1", {
      reason: "dueDate",
      ...change("2026-12-19"),
    });
    expect(due).not.toBeNull();
    at("2026-12-15T15:00:10Z");
    await store().log("p1", { reason: "drag", ...change("2026-12-19") });
    expect(await k.storage.get(`log:p1:${DAY}:${due?.id}`)).toBeUndefined();
    expect(await store().entries("p1", DAY)).toEqual([]);
  });

  it("skips a due date event that arrives just after Tokyo midnight", async () => {
    at("2026-12-15T14:59:30Z");
    await store().log("p1", { reason: "drag", ...change("2026-12-19") });
    at("2026-12-15T15:00:10Z");
    const due = await store().log("p1", {
      reason: "dueDate",
      ...change("2026-12-19"),
    });
    expect(due).toBeNull();
    expect(await store().entries("p1", "2026-12-16")).toEqual([]);
  });

  it("lists nothing when logging a plan change, which has no task dates", async () => {
    at("2026-12-15T03:00:00Z");
    await store().log("p1", { reason: "dueDate", ...change("2026-12-19") });
    k.lists.length = 0;
    const saved = await store().log("p1", {
      reason: "plan",
      tasks: [],
      planDiff: { rows: { t1: { from: 0, to: 1 } } },
    });
    expect(saved).not.toBeNull();
    expect(k.lists).toEqual([]);
    expect(await store().entries("p1", DAY)).toHaveLength(2);
  });

  it("lists only the minutes the last two minutes touch", async () => {
    await seedHour("2026-12-15T01", 10);
    // 14:58:10Z to 15:00:10Z: two minutes of Tokyo 2026-12-15, one of 12-16.
    const minutes = [
      "log:p1:2026-12-15:2026-12-15T14:58",
      "log:p1:2026-12-15:2026-12-15T14:59",
      "log:p1:2026-12-16:2026-12-15T15:00",
    ];
    at("2026-12-15T15:00:10Z");
    for (const reason of ["drag", "dueDate"] as const) {
      k.lists.length = 0;
      await store().log("p1", { reason, ...change("2026-12-25") });
      const prefixes = k.lists.map((l) => (l.prefix ?? "").replace(/:$/, ""));
      expect([reason, prefixes.length > 0 && prefixes.length <= 3]).toEqual([
        reason,
        true,
      ]);
      for (const prefix of prefixes) expect(minutes).toContain(prefix);
    }
  });
});
