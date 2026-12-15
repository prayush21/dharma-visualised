/**
 * Pure maths for the minimap: a square of `size` px that shows the whole layout box,
 * scaled uniformly and centred. No DOM, so it is tested in node.
 */
import type { Camera, Viewport } from "./layout/camera";
import type { Box, Point } from "./layout/geometry";

export interface MinimapMap {
  /** Side of the minimap square, in minimap px. */
  size: number;
  /** Minimap px per world unit. */
  scale: number;
  /** World point drawn at the middle of the minimap. */
  cx: number;
  cy: number;
}

export interface MiniRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Fit a world box into a `size` px square with `padding` px on every side. */
export function minimapMap(box: Box, size: number, padding = 0): MinimapMap {
  const w = Math.max(1, box.maxX - box.minX);
  const h = Math.max(1, box.maxY - box.minY);
  const avail = Math.max(1, size - padding * 2);
  return { size, scale: avail / Math.max(w, h), cx: (box.minX + box.maxX) / 2, cy: (box.minY + box.maxY) / 2 };
}

export function worldToMini(m: MinimapMap, p: Point): Point {
  return { x: (p.x - m.cx) * m.scale + m.size / 2, y: (p.y - m.cy) * m.scale + m.size / 2 };
}

export function miniToWorld(m: MinimapMap, p: Point): Point {
  return { x: (p.x - m.size / 2) / m.scale + m.cx, y: (p.y - m.size / 2) / m.scale + m.cy };
}

/** SVG transform that draws world coordinates in minimap px. */
export function minimapTransform(m: MinimapMap): string {
  return `translate(${m.size / 2 - m.cx * m.scale} ${m.size / 2 - m.cy * m.scale}) scale(${m.scale})`;
}

/**
 * The part of the world the main camera sees, in minimap px. The rectangle is
 * clamped to the minimap square (so a far zoom-out does not draw past the edge)
 * and never smaller than `minSide` px (so a deep zoom-in stays visible), keeping
 * its centre on the camera when it can.
 */
export function viewportRect(m: MinimapMap, cam: Camera, vp: Viewport, minSide = 4): MiniRect {
  const c = worldToMini(m, cam);
  const w = Math.max(minSide, (vp.width / cam.k) * m.scale);
  const h = Math.max(minSide, (vp.height / cam.k) * m.scale);
  const x0 = Math.max(0, c.x - w / 2);
  const y0 = Math.max(0, c.y - h / 2);
  const x1 = Math.min(m.size, c.x + w / 2);
  const y1 = Math.min(m.size, c.y + h / 2);
  // Off the map entirely: pin a minimal rect to the nearest edge so it stays findable.
  const clampTo = (v: number) => Math.min(m.size - minSide, Math.max(0, v));
  if (x1 - x0 < minSide || y1 - y0 < minSide) {
    const x = x1 - x0 < minSide ? clampTo(c.x - minSide / 2) : x0;
    const y = y1 - y0 < minSide ? clampTo(c.y - minSide / 2) : y0;
    return {
      x,
      y,
      width: x1 - x0 < minSide ? minSide : x1 - x0,
      height: y1 - y0 < minSide ? minSide : y1 - y0,
    };
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export function inRect(r: MiniRect, p: Point, pad = 0): boolean {
  return p.x >= r.x - pad && p.x <= r.x + r.width + pad && p.y >= r.y - pad && p.y <= r.y + r.height + pad;
}
