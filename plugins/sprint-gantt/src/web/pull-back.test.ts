import { describe, expect, it } from "vite-plus/test";
import { outOfBounds } from "./edit.js";
import { allBars, type Model } from "./model.js";
import { pullBack } from "./pull-back.js";
import { frame, item, kid, model as build } from "./test-model.js";

// Bars whose dates differ between two models.
function changedTasks(before: Model, after: Model) {
  const old = new Map(allBars(before).map((b) => [b.id, b]));
  return allBars(after)
    .filter(
      (b) => old.get(b.id)?.start !== b.start || old.get(b.id)?.end !== b.end,
    )
    .map(({ id, start, end }) => ({ id, start, end }));
}

function model(): Model {
  return build([
    frame("s", 0, 30, [
      // sticks out of the Sprint by 5 days, its kid moves with it
      item("late", 20, 35, { kids: [kid("lateKid", 30, 35)] }),
      // fine itself, one kid starts too early, one is longer than the box
      item("ok", 10, 14, {
        row: 1,
        kids: [kid("early", 8, 11), kid("long", 9, 16, 1)],
      }),
    ]),
  ]);
}

describe("pullBack", () => {
  it("brings every bar inside its box and keeps lengths when they fit", () => {
    const before = model();
    const after = pullBack(before);
    expect([...outOfBounds(before)].sort()).toEqual(["early", "late", "long"]);
    expect(outOfBounds(after).size).toBe(0);
    const byId = new Map(changedTasks(before, after).map((c) => [c.id, c]));
    expect(byId.get("late")).toEqual({ id: "late", start: 15, end: 30 });
    expect(byId.get("lateKid")).toEqual({ id: "lateKid", start: 25, end: 30 });
    expect(byId.get("early")).toEqual({ id: "early", start: 10, end: 13 });
    expect(byId.get("long")).toEqual({ id: "long", start: 10, end: 14 });
    expect(byId.has("ok")).toBe(false);
  });
});

describe("pullBack outside Sprints", () => {
  it("fits sub-tasks into a row that belongs to no Sprint", () => {
    const m = build([], [item("p", 10, 20, { kids: [kid("k", 18, 24)] })]);
    const back = pullBack(m);
    expect(back.loose[0]?.kids[0]).toMatchObject({ start: 14, end: 20 });
    expect(back.loose[0]).toMatchObject({ start: 10, end: 20 });
  });
});
