import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { DataValidationError, validateData } from "../src/lib/data/validate";
import { buildDetails } from "../src/lib/detail";
import {
  boxAroundPoints,
  buildJourney,
  initialJourneyState,
  isDeciding,
  isFullyRevealed,
  journeyHash,
  journeyLegs,
  journeyReducer,
  judgements,
  shownLayers,
  stopIndexFromHash,
  type JourneyAction,
  type JourneyState,
} from "../src/lib/journey";

const read = (name: string) => JSON.parse(readFileSync(join(process.cwd(), "data", `${name}.json`), "utf8"));
const raw = () => ({
  centre: read("centre"),
  characters: read("characters"),
  moments: read("moments"),
  tellings: read("tellings"),
  contexts: read("contexts"),
  threads: read("threads"),
  journey: read("journey"),
});
const data = validateData(raw());
const journey = buildJourney(data, buildDetails(data));
const stops = journey.stops;
const run = (actions: JourneyAction[], from: JourneyState = initialJourneyState) =>
  actions.reduce((s, a) => journeyReducer(stops, s, a), from);

test("every stop resolves, in order, to its node", () => {
  assert.equal(stops.length, data.journey.stops.length);
  stops.forEach((s, i) => {
    assert.equal(s.index, i);
    assert.equal(s.id, data.journey.stops[i].id);
    assert.equal(s.nodeId, data.journey.stops[i].nodeId);
    assert.ok(s.layers.length > 0, `${s.id} has no layers`);
    assert.ok(s.narration.length > 0);
  });
});

test("the journey starts at the centre and moves outward", () => {
  assert.equal(stops[0].nodeId, "centre");
  assert.equal(stops[0].kind, "centre");
  assert.equal(stops[0].camera.frame, "wheel");
});

test("crossroads stops carry the moment's two duties and the full lens in reveal order", () => {
  const crossroads = stops.filter((s) => s.crossroads);
  assert.ok(crossroads.length >= 3, "expected several decision points");
  for (const s of crossroads) {
    const m = data.moments.find((x) => x.id === s.nodeId);
    assert.ok(m, `${s.id} should point at a moment`);
    assert.equal(s.crossroads!.invoked.kind, m.lens.dutyInvoked.kind);
    assert.equal(s.crossroads!.competing.kind, m.lens.competingDuty.kind);
    assert.equal(s.crossroads!.character.id, m.sector);
    assert.deepEqual(
      s.layers.map((l) => l.key),
      ["happened", "intent", "context", "consequence", "stance"],
    );
    assert.deepEqual(s.contextIds, m.lens.contextRevealed.contextIds);
  }
});

test("the stance layer reports the text's position, never a verdict of ours", () => {
  for (const s of stops) {
    const stance = s.layers.find((l) => l.key === "stance");
    if (!stance || stance.key !== "stance") continue;
    const m = data.moments.find((x) => x.id === s.nodeId)!;
    assert.equal(stance.value, m.lens.stance.value);
    assert.equal(stance.note, m.lens.stance.note);
  }
});

test("journey prose avoids em dashes", () => {
  for (const s of data.journey.stops) assert.ok(!s.narration.includes("—"), `${s.id} uses an em dash`);
  assert.ok(!data.journey.title.includes("—"));
});

test("decide, then reveal: a crossroads shows nothing until the viewer judges", () => {
  const i = stops.findIndex((s) => s.crossroads);
  const stop = stops[i];
  let s = run([{ type: "start", index: i }]);
  assert.equal(s.status, "active");
  assert.ok(isDeciding(stop, s));
  assert.equal(shownLayers(stop, s), 0);

  // "next" cannot skip the crossroads.
  s = run([{ type: "next" }, { type: "revealAll" }], s);
  assert.equal(s.index, i);
  assert.ok(isDeciding(stop, s));

  s = run([{ type: "decide", choice: "competing" }], s);
  assert.equal(s.choices[stop.id], "competing");
  assert.equal(shownLayers(stop, s), 1);

  // Each "next" unfolds one more layer, then moves on.
  for (let n = 2; n <= stop.layers.length; n++) {
    s = run([{ type: "next" }], s);
    assert.equal(shownLayers(stop, s), n);
    assert.equal(s.index, i);
  }
  assert.ok(isFullyRevealed(stop, s));
  s = run([{ type: "next" }], s);
  assert.equal(s.index, i + 1);
});

test("a judgement cannot be changed once the reveal has begun", () => {
  const i = stops.findIndex((s) => s.crossroads);
  const s = run([
    { type: "start", index: i },
    { type: "decide", choice: "invoked" },
    { type: "decide", choice: "subtle" },
  ]);
  assert.equal(s.choices[stops[i].id], "invoked");
  assert.equal(shownLayers(stops[i], s), 1);
});

test("stops without a crossroads open on their first layer", () => {
  const s = run([{ type: "start" }]);
  assert.equal(s.index, 0);
  assert.ok(!isDeciding(stops[0], s));
  assert.equal(shownLayers(stops[0], s), 1);
});

test("going back keeps what was revealed; pause and resume return to the same place", () => {
  const i = stops.findIndex((s) => s.crossroads);
  let s = run([
    { type: "start", index: i },
    { type: "decide", choice: "subtle" },
    { type: "revealAll" },
    { type: "next" },
    { type: "prev" },
  ]);
  assert.equal(s.index, i);
  assert.ok(isFullyRevealed(stops[i], s));
  s = run([{ type: "pause" }], s);
  assert.equal(s.status, "paused");
  s = run([{ type: "resume" }], s);
  assert.equal(s.status, "active");
  assert.equal(s.index, i);
});

test("walking every stop ends in the summary; restart and exit clear it", () => {
  let s = run([{ type: "start" }]);
  for (let guard = 0; guard < 200 && s.status === "active"; guard++) {
    const stop = stops[s.index];
    s = journeyReducer(stops, s, isDeciding(stop, s) ? { type: "decide", choice: "invoked" } : { type: "next" });
  }
  assert.equal(s.status, "done");
  const rows = judgements(stops, s);
  assert.equal(rows.length, stops.filter((x) => x.crossroads).length);
  for (const r of rows) {
    assert.equal(r.choice, "invoked");
    assert.equal(r.leanedToward?.kind, r.invoked.kind);
  }
  assert.equal(run([{ type: "next" }], s).status, "done");
  assert.equal(run([{ type: "prev" }], s).index, stops.length - 1);
  const again = run([{ type: "restart" }], s);
  assert.equal(again.index, 0);
  assert.deepEqual(again.choices, {});
  assert.equal(run([{ type: "exit" }], s).status, "idle");
});

test("goto clamps to the journey", () => {
  assert.equal(run([{ type: "goto", index: 99 }]).index, stops.length - 1);
  assert.equal(run([{ type: "goto", index: -3 }]).index, 0);
});

test("deep links round-trip through the location hash", () => {
  for (const s of stops) assert.equal(stopIndexFromHash(journeyHash(s.id), stops), s.index);
  assert.equal(stopIndexFromHash("#journey", stops), 0);
  assert.equal(stopIndexFromHash("#journey/not-a-stop", stops), null);
  assert.equal(stopIndexFromHash("#other", stops), null);
  assert.equal(stopIndexFromHash("", stops), null);
});

test("path legs bow away from the centre and skip zero-length legs", () => {
  const legs = journeyLegs([
    { x: 100, y: 0 },
    { x: 0, y: 100 },
    { x: 0, y: 100 },
  ]);
  assert.equal(legs.length, 2);
  assert.equal(legs[1], null);
  const m = /Q(-?[\d.]+) (-?[\d.]+)/.exec(legs[0]!);
  assert.ok(m);
  const [cx, cy] = [Number(m[1]), Number(m[2])];
  // The control point sits further from the origin than the chord's midpoint (50, 50).
  assert.ok(Math.hypot(cx, cy) > Math.hypot(50, 50));
});

test("boxAroundPoints pads every point", () => {
  assert.equal(boxAroundPoints([], 10), null);
  assert.deepEqual(
    boxAroundPoints(
      [
        { x: 0, y: 0 },
        { x: 10, y: -20 },
      ],
      5,
    ),
    { minX: -5, minY: -25, maxX: 15, maxY: 5 },
  );
});

test("validation rejects a crossroads on a node without a dharma lens", () => {
  const bad = raw();
  bad.journey.stops[0].decideFirst = true; // the centre
  assert.throws(
    () => validateData(bad),
    (e: unknown) => e instanceof DataValidationError && e.problems.some((p) => p.includes("decideFirst")),
  );
});
