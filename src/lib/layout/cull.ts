/**
 * Helpers for the canvas: which nodes to render for a camera, and keyboard order.
 * Pure functions, so they are tested in node like the rest of the layout lib.
 */
import { inBox, visibleBox, worldToScreen, type Camera, type Viewport } from "./camera";
import type { Box } from "./geometry";
import type { Layout, LayoutLink, LayoutNode } from "./radial";

/**
 * Ids of the nodes worth rendering for this camera: everything inside the visible
 * box grown by `margin`, plus any forced ids (the selected and focused nodes).
 * A node's label reaches beyond its mark, so the test is padded by `labelPad` world units.
 */
export function visibleNodeIds(
  nodes: readonly LayoutNode[],
  camera: Camera,
  viewport: Viewport,
  forced: Iterable<string | null | undefined> = [],
  margin = 0.5,
  labelPad = 160,
): Set<string> {
  const box = visibleBox(camera, viewport, margin);
  const ids = new Set<string>();
  for (const n of nodes) if (inBox(box, n, n.size + labelPad)) ids.add(n.id);
  for (const id of forced) if (id) ids.add(id);
  return ids;
}

/** Links whose either end is rendered, so a line never stops at an empty spot on screen. */
export function visibleLinks(links: readonly LayoutLink[], ids: ReadonlySet<string>): LayoutLink[] {
  return links.filter((l) => ids.has(l.from) || ids.has(l.to));
}

/**
 * Threads worth drawing for this camera: those whose bounds meet the visible box
 * grown by `margin`, plus any that touch a forced id (the open node's threads always
 * draw, so the panel's links stay visible on the wheel). Long dashed curves are the
 * costliest thing to paint on the canvas, so threads well off screen are dropped.
 */
export function visibleThreads<T extends { from: string; to: string; box: Box }>(
  threads: readonly T[],
  camera: Camera,
  viewport: Viewport,
  forced: ReadonlySet<string> = new Set(),
  margin = 0.5,
): T[] {
  const v = visibleBox(camera, viewport, margin);
  return threads.filter(
    (t) =>
      forced.has(t.from) ||
      forced.has(t.to) ||
      (t.box.maxX >= v.minX && t.box.minX <= v.maxX && t.box.maxY >= v.minY && t.box.minY <= v.maxY),
  );
}

/** Nodes sorted by reading order (centre, then each sector's character, moments, tellings). */
export function nodesInOrder(layout: Pick<Layout, "nodes">): LayoutNode[] {
  return [...layout.nodes].sort((a, b) => a.order - b.order);
}

/**
 * The node before or after `id` in reading order, or null at either end, so Tab
 * from the last node (or Shift+Tab from the first) can leave the canvas.
 */
export function adjacentInOrder(sorted: readonly LayoutNode[], id: string, dir: 1 | -1): LayoutNode | null {
  const i = sorted.findIndex((n) => n.id === id);
  if (i < 0) return null;
  return sorted[i + dir] ?? null;
}

/**
 * True when a world point sits outside the viewport shrunk by `inset` screen pixels
 * on each side (and by `rightReserve` / `bottomReserve` for panels covering the canvas).
 */
export function isNearEdge(
  camera: Camera,
  viewport: Viewport,
  p: { x: number; y: number },
  inset: number,
  rightReserve = 0,
  bottomReserve = 0,
): boolean {
  const s = worldToScreen(camera, viewport, p);
  return (
    s.x < inset ||
    s.y < inset ||
    s.x > viewport.width - rightReserve - inset ||
    s.y > viewport.height - bottomReserve - inset
  );
}
