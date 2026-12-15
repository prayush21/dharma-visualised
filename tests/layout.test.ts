import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { validateData, type Dataset, type RawData } from "../src/lib/data/validate";
import {
  LAYOUT,
  NAME_REF_ZOOM,
  TAU,
  boxesOverlap,
  computeLayout,
  fitBox,
  frameBox,
  labelBox,
  panBy,
  screenToWorld,
  visibleBox,
  worldToScreen,
  zoomAt,
  type Layout,
  type LayoutInput,
} from "../src/lib/layout";
import type { Character, Moment, Telling } from "../src/lib/schema";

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

/** Clockwise angle from a to b, in [0, TAU). */
const cw = (a: number, b: number) => (((b - a) % TAU) + TAU) % TAU;

/** A synthetic wheel: n characters, m moments each, t tellings per moment. */
function synthetic(n: number, m: number, t: number): LayoutInput {
  const base = seed();
  const moment0 = base.moments[0];
  const telling0 = base.tellings[0];
  const characters: Character[] = [];
  const moments: Moment[] = [];
  const tellings: Telling[] = [];
  for (let c = 0; c < n; c++) {
    characters.push({ id: `c${c}`, name: `C${c}`, epithet: "x", sectorOrder: c, colour: "#000000" });
    for (let k = 0; k < m; k++) {
      const id = `c${c}-m${k}`;
      moments.push({ ...moment0, id, sector: `c${c}`, characterIds: [`c${c}`], storyOrder: k });
      for (let j = 0; j < t; j++) tellings.push({ ...telling0, id: `${id}-t${j}`, momentId: id });
    }
  }
  return { centre: base.centre, characters, moments, tellings };
}

function minRingSpacing(layout: Layout, kind: "moment" | "telling") {
  const ns = layout.nodes.filter((n) => n.kind === kind);
  let min = Infinity;
  for (let i = 0; i < ns.length; i++)
    for (let j = i + 1; j < ns.length; j++)
      min = Math.min(min, Math.hypot(ns[i].x - ns[j].x, ns[i].y - ns[j].y));
  return min;
}

test("seed data lays out every node once, centre at the origin", () => {
  const d = seed();
  const layout = computeLayout(d);
  assert.equal(layout.nodes.length, 1 + d.characters.length + d.moments.length + d.tellings.length);
  assert.equal(new Set(layout.nodes.map((n) => n.id)).size, layout.nodes.length);
  const centre = layout.nodes[0];
  assert.deepEqual([centre.id, centre.x, centre.y], ["centre", 0, 0]);
});

test("sectors run clockwise from the top in sectorOrder and do not overlap", () => {
  const d = seed();
  const layout = computeLayout(d);
  const expected = [...d.characters].sort((a, b) => a.sectorOrder - b.sectorOrder).map((c) => c.id);
  assert.deepEqual(layout.sectors.map((s) => s.id), expected);
  // The first sector straddles 12 o'clock.
  assert.ok(Math.abs(layout.sectors[0].mid) < 1e-9);
  for (let i = 1; i < layout.sectors.length; i++) assert.ok(layout.sectors[i].start >= layout.sectors[i - 1].end);
  const last = layout.sectors.at(-1)!;
  assert.ok(last.end - layout.sectors[0].start <= TAU + 1e-9);
});

test("moments follow story order clockwise inside their own sector", () => {
  const d = seed();
  const layout = computeLayout(d);
  for (const s of layout.sectors) {
    const ms = d.moments.filter((m) => m.sector === s.id).sort((a, b) => a.storyOrder - b.storyOrder);
    const angles = ms.map((m) => layout.nodes.find((n) => n.id === m.id)!.angle);
    for (const a of angles) assert.ok(a > s.start && a < s.end, `${s.id} moment outside its sector`);
    for (let i = 1; i < angles.length; i++) assert.ok(cw(angles[i - 1], angles[i]) < Math.PI, "not clockwise");
  }
});

test("tellings sit on the outer ring next to the moment they retell", () => {
  const d = seed();
  const layout = computeLayout(d);
  for (const t of d.tellings) {
    const node = layout.nodes.find((n) => n.id === t.id)!;
    const moment = layout.nodes.find((n) => n.id === t.momentId)!;
    assert.equal(node.parent, moment.id);
    assert.equal(node.sector, moment.sector);
    assert.ok(node.r > moment.r);
    assert.ok(Math.abs(node.angle - moment.angle) < 0.5);
  }
});

test("reading order is centre, then each sector's character, moments and tellings", () => {
  const layout = computeLayout(seed());
  const orders = layout.nodes.map((n) => n.order);
  assert.deepEqual(orders, [...orders].sort((a, b) => a - b));
  assert.equal(layout.nodes[1].kind, "character");
});

test("adding a character re-flows the wheel instead of overlapping", () => {
  const d = seed();
  const before = computeLayout(d);
  const extra: Character = { id: "krishna", name: "Krishna", epithet: "x", sectorOrder: 3, colour: "#123456" };
  const after = computeLayout({ ...d, characters: [...d.characters, extra] });
  assert.equal(after.sectors.length, before.sectors.length + 1);
  assert.ok(after.sectors[0].end - after.sectors[0].start < before.sectors[0].end - before.sectors[0].start);
});

test("the layout is deterministic", () => {
  assert.deepEqual(computeLayout(seed()), computeLayout(seed()));
});

test("a 15-character wheel with 150+ nodes keeps the minimum spacing on each ring", () => {
  const input = synthetic(15, 8, 2);
  const start = performance.now();
  const layout = computeLayout(input);
  const ms = performance.now() - start;
  assert.ok(layout.nodes.length > 150, `only ${layout.nodes.length} nodes`);
  assert.ok(ms < 50, `layout took ${ms.toFixed(1)}ms`);
  assert.ok(minRingSpacing(layout, "moment") >= LAYOUT.minMomentSpacing - 1e-6);
  assert.ok(minRingSpacing(layout, "telling") >= LAYOUT.minTellingSpacing - 1e-6);
});

const PLANNED = [
  "Draupadi",
  "Karna",
  "Bhishma",
  "Krishna",
  "Yudhishthira",
  "Arjuna",
  "Kunti",
  "Gandhari",
  "Drona",
  "Duryodhana",
  "Vidura",
  "Amba / Shikhandi",
  "Ashvatthama",
  "Shakuni",
  "Ekalavya",
];

test("15 character names fit the band: no two overlap and none covers the centre or a moment", () => {
  const input = synthetic(15, 8, 2);
  input.characters = input.characters.map((c, i) => ({ ...c, name: PLANNED[i] }));
  const layout = computeLayout(input);
  const chars = layout.nodes.filter((n) => n.kind === "character");
  assert.equal(chars.length, 15);
  // Names stop growing in world space below NAME_REF_ZOOM, so that zoom is the worst case.
  for (const k of [0.08, NAME_REF_ZOOM, 0.5, 2]) {
    const boxes = chars.map((n) => labelBox(n, "centre", k)!);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++)
        assert.ok(!boxesOverlap(boxes[i], boxes[j]), `${chars[i].label} overlaps ${chars[j].label} at k=${k}`);
      const b = boxes[i];
      const nearest = Math.hypot(Math.max(0, b.minX, -b.maxX), Math.max(0, b.minY, -b.maxY));
      assert.ok(nearest >= layout.rings.centre + 8, `${chars[i].label} covers the centre at k=${k}`);
      const far = Math.hypot(Math.max(-b.minX, b.maxX), Math.max(-b.minY, b.maxY));
      assert.ok(far < layout.rings.moments - LAYOUT.momentSize, `${chars[i].label} reaches the moments at k=${k}`);
    }
  }
  // The band moved out for them, and a three-character wheel did not need to.
  assert.ok(layout.rings.bandInner > LAYOUT.bandInner);
  assert.ok(computeLayout(synthetic(3, 6, 2)).rings.bandInner < layout.rings.bandInner);
});

test("heavily crowded tellings stagger into two lanes and keep their spacing", () => {
  const layout = computeLayout(synthetic(12, 6, 6));
  assert.equal(layout.rings.tellings.length, 2);
  assert.ok(minRingSpacing(layout, "telling") >= LAYOUT.minTellingSpacing - 1e-6);
});

test("a character with no moments still gets a sector", () => {
  const d = seed();
  const extra: Character = { id: "vidura", name: "Vidura", epithet: "x", sectorOrder: 9, colour: "#123456" };
  const layout = computeLayout({ ...d, characters: [...d.characters, extra] });
  const s = layout.sectors.find((x) => x.id === "vidura")!;
  assert.ok(s.end > s.start);
});

test("camera: fit, pan and zoom-at-cursor round-trip", () => {
  const vp = { width: 1200, height: 800 };
  const box = { minX: -500, minY: -500, maxX: 500, maxY: 500 };
  const cam = fitBox(box, vp, 1, 0);
  assert.equal(cam.k, 0.8);
  const anchor = { x: 300, y: 200 };
  const w = screenToWorld(cam, vp, anchor);
  const zoomed = zoomAt(cam, vp, 2, anchor);
  const back = worldToScreen(zoomed, vp, w);
  assert.ok(Math.abs(back.x - anchor.x) < 1e-9 && Math.abs(back.y - anchor.y) < 1e-9);
  const panned = panBy(cam, 80, 0);
  assert.ok(panned.x < cam.x);
  const vis = visibleBox(cam, vp);
  assert.ok(Math.abs(vis.maxX - vis.minX - 1500) < 1e-9);
});

test("camera targets resolve from the layout for node, sector and wheel", () => {
  const layout = computeLayout(seed());
  const wheel = frameBox(layout, "wheel", "centre");
  const sector = frameBox(layout, "sector", "karna-armour");
  const node = frameBox(layout, "node", "karna-armour");
  const area = (b: typeof wheel) => (b.maxX - b.minX) * (b.maxY - b.minY);
  assert.ok(area(wheel) > area(sector) && area(sector) > area(node));
});
