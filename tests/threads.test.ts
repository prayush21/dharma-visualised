import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { validateData, type Dataset, type RawData } from "../src/lib/data/validate";
import {
  HALO,
  TAU,
  computeLayout,
  contextKindColour,
  crossThreadStyle,
  layoutContexts,
  layoutThreads,
} from "../src/lib/layout";
import type { Context } from "../src/lib/schema";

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

/** Smallest angular distance between two angles. */
const angDist = (a: number, b: number) => {
  const d = (((a - b) % TAU) + TAU) % TAU;
  return Math.min(d, TAU - d);
};

function all(d: Dataset) {
  const layout = computeLayout(d);
  const halo = layoutContexts(layout, d.contexts);
  const threads = layoutThreads(layout, halo.nodes, d.threads, d.contexts);
  return { layout, halo, threads };
}

function minChord(nodes: { x: number; y: number }[]) {
  let min = Infinity;
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++)
      min = Math.min(min, Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y));
  return min;
}

test("every seed context gets one halo node outside the outer telling lane", () => {
  const d = seed();
  const { layout, halo } = all(d);
  assert.equal(halo.nodes.length, d.contexts.length);
  assert.deepEqual(new Set(halo.nodes.map((n) => n.id)), new Set(d.contexts.map((c) => c.id)));
  const outer = layout.rings.tellings.at(-1)!;
  for (const n of halo.nodes) {
    assert.equal(n.kind, "context");
    assert.ok(n.r >= outer + HALO.offset - 1e-9);
    assert.ok(Math.abs(Math.hypot(n.x, n.y) - n.r) < 1e-6);
    assert.equal(n.colour, contextKindColour[n.contextKind]);
  }
  // Ids stay unique across the whole wheel, and reading order continues after the layout.
  const ids = [...layout.nodes, ...halo.nodes].map((n) => n.id);
  assert.equal(new Set(ids).size, ids.length);
  const lastOrder = Math.max(...layout.nodes.map((n) => n.order));
  assert.deepEqual(
    halo.nodes.map((n) => n.order),
    halo.nodes.map((_, i) => lastOrder + 1 + i),
  );
  // The framing box contains the halo.
  for (const n of halo.nodes) assert.ok(n.x > halo.box.minX && n.x < halo.box.maxX && n.y > halo.box.minY && n.y < halo.box.maxY);
});

test("seed contexts sit near the moments they cause and keep their spacing", () => {
  const d = seed();
  const { layout, halo } = all(d);
  assert.ok(minChord(halo.nodes) >= HALO.minSpacing - 1e-6);
  for (const n of halo.nodes) {
    const ctx = d.contexts.find((c) => c.id === n.id)!;
    const caused = ctx.causes.map((id) => layout.nodes.find((m) => m.id === id)!);
    const nearest = Math.min(...caused.map((m) => angDist(m.angle, n.angle)));
    const sector = layout.sectors.find((s) => s.id === ctx.characterIds[0])!;
    // Within half a radian of a caused moment, or inside its own sector.
    const inSector = angDist(n.angle, sector.mid) <= (sector.end - sector.start) / 2 + 0.05;
    assert.ok(nearest < 0.5 || inSector, `${n.id} drifted ${nearest.toFixed(2)} rad from its moments`);
    assert.equal(n.sector, ctx.characterIds[0]);
  }
});

test("a crowded halo (40 contexts causing one moment) spreads out and grows", () => {
  const d = seed();
  const layout = computeLayout(d);
  const base = d.contexts[0];
  const target = d.moments[0].id;
  const crowd: Context[] = Array.from({ length: 40 }, (_, i) => ({ ...base, id: `crowd-${i}`, causes: [target] }));
  const halo = layoutContexts(layout, crowd);
  assert.equal(halo.nodes.length, 40);
  assert.ok(minChord(halo.nodes) >= HALO.minSpacing - 1e-6);
  const outer = layout.rings.tellings.at(-1)!;
  assert.ok(halo.ring >= outer + HALO.offset);
  // Still centred on the moment they cause.
  const m = layout.nodes.find((n) => n.id === target)!;
  const sx = halo.nodes.reduce((s, n) => s + Math.sin(n.angle), 0);
  const sy = halo.nodes.reduce((s, n) => s + Math.cos(n.angle), 0);
  if (Math.hypot(sx, sy) > 1) assert.ok(angDist(Math.atan2(sx, sy), m.angle) < 0.2);
  // Many more than fit on the base ring: the halo grows.
  const many: Context[] = Array.from({ length: 200 }, (_, i) => ({ ...base, id: `many-${i}`, causes: [target] }));
  const big = layoutContexts(layout, many);
  assert.ok(big.ring > outer + HALO.offset);
  assert.ok(minChord(big.nodes) >= HALO.minSpacing - 1e-6);
});

test("every seed thread and context-cause pair yields a finite path with a unique id", () => {
  const d = seed();
  const { threads } = all(d);
  const pairs = d.contexts.reduce((s, c) => s + c.causes.length, 0);
  assert.deepEqual(threads.missing, []);
  assert.equal(threads.paths.length, d.threads.length + pairs);
  assert.equal(new Set(threads.paths.map((p) => p.id)).size, threads.paths.length);
  for (const p of threads.paths) {
    assert.ok(p.d.startsWith("M"), p.id);
    const nums = p.d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    assert.ok(nums.length >= 6 && nums.every(Number.isFinite), p.id);
    assert.ok(Number.isFinite(p.mid.x) && Number.isFinite(p.mid.y), p.id);
    if (p.category === "cross") {
      assert.notEqual(p.kind, "context");
      assert.deepEqual(p.style, crossThreadStyle[p.kind as keyof typeof crossThreadStyle]);
    } else {
      assert.equal(p.kind, "context");
      assert.ok(p.style.dash);
    }
  }
});

test("thread endpoints stop at the node edge, and a centre thread starts at the centre disk", () => {
  const d = seed();
  const { layout, threads } = all(d);
  const centre = layout.nodes.find((n) => n.id === "centre")!;
  const p = threads.paths.find((t) => t.from === "centre")!;
  const [x, y] = p.d.slice(1).split(/[\s,Q]+/).map(Number);
  assert.ok(Math.abs(Math.hypot(x, y) - centre.size) < 0.05);
});

test("thread layout is deterministic", () => {
  assert.deepEqual(all(seed()), all(seed()));
});

test("a thread to an unknown id lands in missing instead of throwing", () => {
  const d = seed();
  const layout = computeLayout(d);
  const halo = layoutContexts(layout, d.contexts);
  const bad = [{ from: d.moments[0].id, to: "nobody-here", kind: "causes" as const, note: "x" }];
  const badCtx: Context[] = [{ ...d.contexts[0], causes: ["no-such-moment"] }];
  const out = layoutThreads(layout, halo.nodes, bad, badCtx);
  assert.deepEqual(out.paths, []);
  assert.deepEqual(out.missing, [`${d.moments[0].id}->nobody-here:causes`, `${d.contexts[0].id}->no-such-moment:context`]);
});
