import assert from "node:assert/strict";
import { test } from "node:test";
import { fitBox, visibleBox, type Box } from "../src/lib/layout";
import { inRect, miniToWorld, minimapMap, minimapTransform, viewportRect, worldToMini } from "../src/lib/minimap";

const box: Box = { minX: -1000, minY: -800, maxX: 1000, maxY: 800 };
const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test("the map fits the larger side of the box and centres it", () => {
  const m = minimapMap(box, 168, 4);
  close(m.scale, 160 / 2000);
  const c = worldToMini(m, { x: 0, y: 0 });
  close(c.x, 84);
  close(c.y, 84);
  const left = worldToMini(m, { x: -1000, y: 0 });
  close(left.x, 4);
  const top = worldToMini(m, { x: 0, y: -800 });
  close(top.y, 84 - 800 * m.scale);
});

test("worldToMini and miniToWorld are inverses", () => {
  const m = minimapMap({ minX: 100, minY: -50, maxX: 900, maxY: 1200 }, 112, 6);
  for (const p of [
    { x: 0, y: 0 },
    { x: 433.5, y: -12 },
    { x: -2000, y: 5000 },
  ]) {
    const back = miniToWorld(m, worldToMini(m, p));
    close(back.x, p.x, 1e-6);
    close(back.y, p.y, 1e-6);
  }
});

test("the SVG transform matches worldToMini", () => {
  const m = minimapMap(box, 168, 4);
  const match = /translate\(([-\d.e]+) ([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(minimapTransform(m));
  assert.ok(match);
  const [tx, ty, k] = match.slice(1).map(Number);
  const p = { x: 321, y: -456 };
  const q = worldToMini(m, p);
  close(p.x * k + tx, q.x, 1e-9);
  close(p.y * k + ty, q.y, 1e-9);
});

test("the viewport rect covers what the camera sees", () => {
  const m = minimapMap(box, 168, 0);
  const vp = { width: 800, height: 600 };
  const cam = { x: 200, y: -100, k: 2 };
  const r = viewportRect(m, cam, vp);
  const vis = visibleBox(cam, vp);
  const a = worldToMini(m, { x: vis.minX, y: vis.minY });
  const b = worldToMini(m, { x: vis.maxX, y: vis.maxY });
  close(r.x, a.x, 1e-9);
  close(r.y, a.y, 1e-9);
  close(r.width, b.x - a.x, 1e-9);
  close(r.height, b.y - a.y, 1e-9);
});

test("a camera fitted to the box gives a rect that fills the map", () => {
  const m = minimapMap(box, 168, 0);
  const vp = { width: 1000, height: 1000 };
  const r = viewportRect(m, fitBox(box, vp, 1, 0), vp);
  close(r.x, 0, 1e-6);
  close(r.width, 168, 1e-6);
});

test("the rect is clamped to the map when zoomed far out", () => {
  const m = minimapMap(box, 168, 0);
  const r = viewportRect(m, { x: 0, y: 0, k: 0.01 }, { width: 1200, height: 800 });
  assert.deepEqual(r, { x: 0, y: 0, width: 168, height: 168 });
});

test("the rect keeps a minimum size when zoomed far in", () => {
  const m = minimapMap(box, 168, 0);
  const r = viewportRect(m, { x: 0, y: 0, k: 1000 }, { width: 400, height: 300 }, 4);
  close(r.width, 4);
  close(r.height, 4);
  close(r.x + r.width / 2, 84);
  close(r.y + r.height / 2, 84);
});

test("a camera off the map pins a minimal rect to the edge", () => {
  const m = minimapMap(box, 168, 0);
  const r = viewportRect(m, { x: 50_000, y: 0, k: 1 }, { width: 400, height: 300 }, 4);
  close(r.x, 164);
  close(r.width, 4);
  assert.ok(r.y >= 0 && r.y + r.height <= 168);
});

test("inRect respects padding", () => {
  const r = { x: 10, y: 10, width: 20, height: 20 };
  assert.ok(inRect(r, { x: 15, y: 15 }));
  assert.ok(!inRect(r, { x: 8, y: 15 }));
  assert.ok(inRect(r, { x: 8, y: 15 }, 2));
});
