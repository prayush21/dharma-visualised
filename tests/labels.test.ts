import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { validateData, type Dataset, type RawData } from "../src/lib/data/validate";
import {
  LABEL_NEVER,
  LABEL_STYLE,
  LOD_STEP,
  ZOOM_LADDER,
  boxesOverlap,
  computeLabelZoom,
  computeLayout,
  hitRadius,
  labelBox,
  labelSize,
  labelStep,
  labelStepCss,
  layoutContexts,
  lodForStep,
  markBox,
  planLabels,
  zoomStep,
  type LabelNode,
} from "../src/lib/layout";
import type { Character, Context, Moment, Telling } from "../src/lib/schema";

const read = (name: string) => JSON.parse(readFileSync(join(process.cwd(), "data", `${name}.json`), "utf8"));
const seed = (): Dataset =>
  validateData({
    centre: read("centre"),
    characters: read("characters"),
    moments: read("moments"),
    tellings: read("tellings"),
    contexts: read("contexts"),
    threads: read("threads"),
    journey: read("journey"),
  } satisfies RawData);

/** All canvas nodes, as page.tsx merges them: layout nodes plus the context halo. */
function canvasNodes(d: Pick<Dataset, "centre" | "characters" | "moments" | "tellings" | "contexts">): LabelNode[] {
  const base = computeLayout(d);
  return [...base.nodes, ...layoutContexts(base, d.contexts).nodes];
}

const TITLES = [
  "The vow",
  "A question in the sabha",
  "Exile in the forest",
  "The game of dice",
  "Born of the sun, set adrift",
  "The terrible vow",
  "A boon asked five times",
  "Death at will and the bed of arrows",
];
const WORKS = ["Mrityunjaya", "Vulgate Sabha Parva", "Rashmirathi", "Mahabharat (TV series)"];

/** 15 characters x 8 moments x 2 tellings, plus two contexts per character. */
function stress() {
  const d = seed();
  const characters: Character[] = [];
  const moments: Moment[] = [];
  const tellings: Telling[] = [];
  const contexts: Context[] = [];
  for (let c = 0; c < 15; c++) {
    const id = `c${c}`;
    characters.push({ id, name: `Character ${c}`, epithet: "x", sectorOrder: c, colour: "#000000" });
    for (let k = 0; k < 8; k++) {
      const mid = `${id}-m${k}`;
      moments.push({ ...d.moments[0], id: mid, sector: id, characterIds: [id], storyOrder: k, title: TITLES[(k + c) % 8] });
      for (let j = 0; j < 2; j++)
        tellings.push({ ...d.tellings[0], id: `${mid}-t${j}`, momentId: mid, work: WORKS[(k + j + c) % 4] });
    }
    contexts.push({ ...d.contexts[0], id: `ctx${c}a`, characterIds: [id], causes: [`${id}-m1`, `${id}-m3`] });
    contexts.push({ ...d.contexts[0], id: `ctx${c}b`, title: "Friendship", characterIds: [id], causes: [`${id}-m6`] });
  }
  return { centre: d.centre, characters, moments, tellings, contexts };
}

/**
 * Independent check of the engine's promise: at every ladder step, the labels shown
 * at that step overlap neither each other nor any node mark other than their own.
 */
function assertNoOverlap(nodes: LabelNode[]) {
  const plan = planLabels(nodes);
  const marks = nodes.map((n) => ({ id: n.id, box: markBox(n) }));
  ZOOM_LADDER.forEach((k, step) => {
    const shown = nodes
      .filter((n) => labelStep(plan.zoom[n.id]) <= step)
      .map((n) => ({ n, box: labelBox(n, plan.side[n.id], k) }))
      .filter((x) => x.box !== null);
    for (let i = 0; i < shown.length; i++) {
      for (let j = i + 1; j < shown.length; j++)
        assert.ok(!boxesOverlap(shown[i].box!, shown[j].box!), `${shown[i].n.id} x ${shown[j].n.id} at k=${k.toFixed(2)}`);
      if (shown[i].n.kind === "character") continue; // names sit on the band; the centre is checked in layout tests
      for (const m of marks)
        if (m.box && m.id !== shown[i].n.id)
          assert.ok(!boxesOverlap(shown[i].box!, m.box), `${shown[i].n.id} covers the mark of ${m.id} at k=${k.toFixed(2)}`);
    }
  });
  return plan;
}

test("the zoom ladder is geometric from 0.15 to 6 and zoomStep inverts it", () => {
  assert.ok(Math.abs(ZOOM_LADDER[0] - 0.15) < 1e-12);
  assert.ok(Math.abs(ZOOM_LADDER.at(-1)! - 6) < 1e-9);
  const ratio = ZOOM_LADDER[1] / ZOOM_LADDER[0];
  for (let i = 1; i < ZOOM_LADDER.length; i++) assert.ok(Math.abs(ZOOM_LADDER[i] / ZOOM_LADDER[i - 1] - ratio) < 1e-9);
  ZOOM_LADDER.forEach((k, i) => {
    assert.equal(zoomStep(k), i);
    assert.equal(zoomStep(k * 1.01), i);
  });
  assert.equal(zoomStep(0.1), -1);
  assert.equal(labelStep(0), -1);
  assert.equal(labelStep(LABEL_NEVER), ZOOM_LADDER.length);
  assert.equal(lodForStep(-1), "far");
  assert.equal(lodForStep(LOD_STEP.mid - 1), "far");
  assert.equal(lodForStep(LOD_STEP.mid), "mid");
  assert.equal(lodForStep(LOD_STEP.near), "near");
});

test("label size estimates wrap like the CSS max-width", () => {
  // Measured in Chromium: this moment title wraps to three lines of 19.2px.
  const m = labelSize("The svayamvara and Kunti's words", LABEL_STYLE.moment);
  assert.equal(m.lines, 3);
  assert.ok(Math.abs(m.height - 57.6) < 1e-9);
  assert.ok(Math.abs(m.width - 8.2 * 16) < 1e-9, "a wrapped label fills its max-width");
  const short = labelSize("Amba", LABEL_STYLE.moment);
  assert.equal(short.lines, 1);
  assert.ok(short.width > 40 && short.width < 55);
  // Names never wrap.
  assert.equal(labelSize("Amba / Shikhandi", LABEL_STYLE.character).lines, 1);
});

test("a label box sits beside its button and shrinks in world space as 1/sqrt(k)", () => {
  const n: LabelNode = { id: "m", kind: "moment", x: 100, y: 50, angle: 1, size: 13, parent: null, label: "King of Anga", labelSide: "right" };
  const a = labelBox(n, "right", 0.25)!;
  const b = labelBox(n, "right", 1)!;
  assert.ok(a.minX >= n.x + hitRadius(n) - 1 && b.minX >= n.x + hitRadius(n) - 1);
  assert.ok(Math.abs((a.maxX - a.minX) / (b.maxX - b.minX) - 2) < 1e-9);
  const top = labelBox(n, "top", 1)!;
  assert.ok(top.maxY <= n.y - hitRadius(n) + 2 && Math.abs((top.minX + top.maxX) / 2 - n.x) < 1e-9);
});

test("seed: no two labels overlap at any zoom, and semantic floors hold", () => {
  const nodes = canvasNodes(seed());
  const plan = assertNoOverlap(nodes);
  for (const n of nodes) {
    const step = labelStep(plan.zoom[n.id]);
    if (n.kind === "centre" || n.kind === "character") assert.equal(plan.zoom[n.id], 0, n.id);
    if (n.kind === "moment") assert.ok(step >= LOD_STEP.mid, `${n.id} labelled in far`);
    if (n.kind === "telling" || n.kind === "context") assert.ok(step >= LOD_STEP.near, `${n.id} labelled before near`);
    assert.notEqual(plan.zoom[n.id], LABEL_NEVER, `${n.id} never shows`);
  }
  // The default fit at 1440x900 is about 0.44, on the edge of step 4; even at step 4
  // nearly every moment is labelled.
  const fitStep = zoomStep(0.4);
  const moments = nodes.filter((n) => n.kind === "moment");
  const shown = moments.filter((n) => labelStep(plan.zoom[n.id]) <= fitStep);
  assert.ok(shown.length >= moments.length * 0.75, `only ${shown.length}/${moments.length} moments labelled at fit`);
});

test("stress: 15 x 8 x 2 with contexts stays overlap-free, and every label shows by the deepest zoom", () => {
  const nodes = canvasNodes(stress());
  assert.ok(nodes.length > 400);
  const start = performance.now();
  planLabels(nodes);
  const ms = performance.now() - start;
  assert.ok(ms < 1500, `label planning took ${ms.toFixed(0)}ms`);
  const plan = assertNoOverlap(nodes);
  for (const n of nodes) assert.notEqual(plan.zoom[n.id], LABEL_NEVER, `${n.id} never shows`);
});

test("the plan is deterministic and survives JSON (server to client)", () => {
  const nodes = canvasNodes(seed());
  const plan = planLabels(nodes);
  assert.deepEqual(JSON.parse(JSON.stringify(plan)), plan);
  assert.deepEqual(planLabels(nodes), plan);
  assert.deepEqual(computeLabelZoom(nodes), plan.zoom);
});

test("the generated CSS has one show rule per ladder step", () => {
  const css = labelStepCss();
  assert.equal(css.split("\n").length, ZOOM_LADDER.length);
  assert.ok(css.includes(`[data-zoom-step="0"] .node__label:is([data-min-step="0"])`));
  const last = ZOOM_LADDER.length - 1;
  assert.ok(css.includes(`[data-min-step="${last}"]`));
});
