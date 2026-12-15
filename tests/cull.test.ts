import assert from "node:assert/strict";
import { test } from "node:test";
import { adjacentInOrder, isNearEdge, nodesInOrder, visibleLinks, visibleNodeIds } from "../src/lib/layout/cull";
import type { LayoutNode } from "../src/lib/layout";

const node = (id: string, x: number, y: number, order: number): LayoutNode => ({
  id,
  kind: "moment",
  x,
  y,
  angle: 0,
  r: 0,
  size: 10,
  sector: "a",
  parent: null,
  label: id,
  colour: "#000000",
  labelSide: "right",
  order,
});

const nodes = [node("b", 0, 0, 1), node("a", 5000, 0, 0), node("c", -40, 30, 2)];
const vp = { width: 800, height: 600 };

test("visibleNodeIds keeps nodes near the view and forced ids", () => {
  const ids = visibleNodeIds(nodes, { x: 0, y: 0, k: 1 }, vp, [], 0.5, 0);
  assert.deepEqual([...ids].sort(), ["b", "c"]);
  const forced = visibleNodeIds(nodes, { x: 0, y: 0, k: 1 }, vp, ["a", null], 0.5, 0);
  assert.ok(forced.has("a"));
});

test("visibleLinks keeps links with one rendered end", () => {
  const links = [
    { from: "a", to: "b", kind: "spoke" as const },
    { from: "a", to: "x", kind: "spoke" as const },
  ];
  assert.equal(visibleLinks(links, new Set(["b"])).length, 1);
});

test("adjacentInOrder walks reading order and stops at the ends", () => {
  const sorted = nodesInOrder({ nodes });
  assert.deepEqual(sorted.map((n) => n.id), ["a", "b", "c"]);
  assert.equal(adjacentInOrder(sorted, "a", 1)?.id, "b");
  assert.equal(adjacentInOrder(sorted, "a", -1), null);
  assert.equal(adjacentInOrder(sorted, "c", 1), null);
});

test("isNearEdge respects the inset and reserved panel space", () => {
  const cam = { x: 0, y: 0, k: 1 };
  assert.equal(isNearEdge(cam, vp, { x: 0, y: 0 }, 50), false);
  assert.equal(isNearEdge(cam, vp, { x: 380, y: 0 }, 50), true);
  assert.equal(isNearEdge(cam, vp, { x: 200, y: 0 }, 50, 400), true);
});
