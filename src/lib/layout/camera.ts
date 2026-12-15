/**
 * Camera maths for the pan/zoom canvas. Pure functions, no DOM, so they are tested
 * in node and shared by every input (drag, wheel, pinch, keyboard, journey).
 *
 * A camera is the world point at the centre of the viewport plus a zoom factor k
 * (screen pixels per world unit).
 */
import type { Box, Point } from "./geometry";

export interface Camera {
  x: number;
  y: number;
  k: number;
}

export interface Viewport {
  width: number;
  height: number;
}

export const MIN_ZOOM = 0.08;
export const MAX_ZOOM = 6;

export function clampZoom(k: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, k));
}

/** Camera that fits a world box inside the viewport, then applies a zoom multiplier. */
export function fitBox(box: Box, vp: Viewport, zoom = 1, padding = 32): Camera {
  const w = Math.max(1, box.maxX - box.minX);
  const h = Math.max(1, box.maxY - box.minY);
  const availW = Math.max(1, vp.width - padding * 2);
  const availH = Math.max(1, vp.height - padding * 2);
  const k = clampZoom(Math.min(availW / w, availH / h) * zoom);
  return { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2, k };
}

export function worldToScreen(c: Camera, vp: Viewport, p: Point): Point {
  return { x: (p.x - c.x) * c.k + vp.width / 2, y: (p.y - c.y) * c.k + vp.height / 2 };
}

export function screenToWorld(c: Camera, vp: Viewport, p: Point): Point {
  return { x: (p.x - vp.width / 2) / c.k + c.x, y: (p.y - vp.height / 2) / c.k + c.y };
}

/** Move the camera by a screen-space delta (dragging right moves the world right). */
export function panBy(c: Camera, dx: number, dy: number): Camera {
  return { x: c.x - dx / c.k, y: c.y - dy / c.k, k: c.k };
}

/** Zoom by a factor while keeping the world point under `anchor` (screen px) fixed. */
export function zoomAt(c: Camera, vp: Viewport, factor: number, anchor: Point): Camera {
  const k = clampZoom(c.k * factor);
  const before = screenToWorld(c, vp, anchor);
  const next = { ...c, k };
  const after = screenToWorld(next, vp, anchor);
  return { x: c.x + (before.x - after.x), y: c.y + (before.y - after.y), k };
}

/** The visible world rectangle, grown by `margin` (a fraction of its size) on each side. */
export function visibleBox(c: Camera, vp: Viewport, margin = 0): Box {
  const hw = (vp.width / 2 / c.k) * (1 + margin * 2);
  const hh = (vp.height / 2 / c.k) * (1 + margin * 2);
  return { minX: c.x - hw, minY: c.y - hh, maxX: c.x + hw, maxY: c.y + hh };
}

export function inBox(b: Box, p: Point, pad = 0): boolean {
  return p.x >= b.minX - pad && p.x <= b.maxX + pad && p.y >= b.minY - pad && p.y <= b.maxY + pad;
}

/**
 * Interpolate between cameras for an animated move. Zoom moves in log space so a
 * large zoom change feels even, and position follows the zoom so the move does not
 * swing far off the path.
 */
export function lerpCamera(a: Camera, b: Camera, t: number): Camera {
  const k = Math.exp(Math.log(a.k) + (Math.log(b.k) - Math.log(a.k)) * t);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, k };
}

/** CSS/SVG transform that maps world coordinates to screen pixels for this camera. */
export function cameraTransform(c: Camera, vp: Viewport): { tx: number; ty: number; k: number } {
  return { tx: vp.width / 2 - c.x * c.k, ty: vp.height / 2 - c.y * c.k, k: c.k };
}
