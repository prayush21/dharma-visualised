/**
 * Polar helpers. Angles are in radians, measured clockwise from the top of the
 * wheel (12 o'clock), which matches `sectorOrder` ("clockwise from the top").
 * World coordinates have the centre node at (0, 0), with y pointing down as in SVG.
 */

export const TAU = Math.PI * 2;

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function polar(r: number, angle: number): Point {
  return { x: r * Math.sin(angle), y: -r * Math.cos(angle) };
}

export function emptyBox(): Box {
  return { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
}

export function extendBox(b: Box, p: Point, pad = 0): Box {
  return {
    minX: Math.min(b.minX, p.x - pad),
    minY: Math.min(b.minY, p.y - pad),
    maxX: Math.max(b.maxX, p.x + pad),
    maxY: Math.max(b.maxY, p.y + pad),
  };
}

export function boxAround(p: Point, half: number): Box {
  return { minX: p.x - half, minY: p.y - half, maxX: p.x + half, maxY: p.y + half };
}

/** Bounding box of an annular wedge, sampled along both arcs. */
export function wedgeBox(rInner: number, rOuter: number, start: number, end: number): Box {
  let b = emptyBox();
  const steps = Math.max(2, Math.ceil(((end - start) / TAU) * 64));
  for (let i = 0; i <= steps; i++) {
    const a = start + ((end - start) * i) / steps;
    b = extendBox(b, polar(rInner, a));
    b = extendBox(b, polar(rOuter, a));
  }
  return b;
}

/** SVG path for an annular wedge (a ring segment) between two angles. */
export function wedgePath(rInner: number, rOuter: number, start: number, end: number): string {
  const large = end - start > Math.PI ? 1 : 0;
  // A full circle cannot be drawn as one arc; stop just short of it.
  const e = end - start >= TAU ? start + TAU - 1e-4 : end;
  const o1 = polar(rOuter, start);
  const o2 = polar(rOuter, e);
  const i1 = polar(rInner, e);
  const i2 = polar(rInner, start);
  const f = (n: number) => n.toFixed(2);
  return [
    `M${f(o1.x)} ${f(o1.y)}`,
    `A${f(rOuter)} ${f(rOuter)} 0 ${large} 1 ${f(o2.x)} ${f(o2.y)}`,
    `L${f(i1.x)} ${f(i1.y)}`,
    `A${f(rInner)} ${f(rInner)} 0 ${large} 0 ${f(i2.x)} ${f(i2.y)}`,
    "Z",
  ].join(" ");
}
