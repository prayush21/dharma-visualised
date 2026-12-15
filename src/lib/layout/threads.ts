/**
 * Thread geometry: the curves the canvas draws between nodes.
 *
 * Two families:
 *   cross    data threads (threads.json): fork, merge, trimmed, elaborated, causes,
 *            same-scene. Drawn in vermilion; kinds differ by dash and width.
 *   context  one per (context, caused moment) pair, from the halo node to the moment,
 *            in the context kind's colour, thinner and dashed.
 *
 * Curves are quadratic Beziers in world coordinates:
 *   - links between different sectors bow toward the centre, so they run across the
 *     wheel instead of as chords over other nodes; nearly opposite nodes swing around
 *     the character band rather than through the centre disk;
 *   - links within one sector bow gently outward;
 *   - links to or from the centre and context threads are gentle curves.
 * Endpoints stop at the edge of each node's mark (its `size`).
 */
import type { Context, ContextKind, ThreadKind } from "@/lib/schema";
import { palette } from "@/lib/theme";
import { contextKindColour } from "./contextTheme";
import type { Box, Point } from "./geometry";
import type { ContextNode } from "./halo";
import type { Layout } from "./radial";

export type ThreadPathKind = ThreadKind | "context";

export interface ThreadStyle {
  /** SVG stroke-dasharray, or null for a solid line. */
  dash: string | null;
  width: number;
  colour: string;
}

export interface ThreadPath {
  /** Stable and unique: `${from}->${to}:${kind}`. */
  id: string;
  from: string;
  to: string;
  kind: ThreadPathKind;
  note?: string;
  /** For context threads, the kind of context. */
  contextKind?: ContextKind;
  /** SVG path data in world coordinates. */
  d: string;
  category: "cross" | "context";
  style: ThreadStyle;
  /** A point on the curve (t = 0.5) for a label or hit target. */
  mid: Point;
  /** Bounds of the curve's control polygon, which contains the curve; used to cull. */
  box: Box;
}

/**
 * Cross-thread styles. All vermilion (#B23A1E) per the brief. Widths and dashes are
 * screen pixels: the canvas scales them by the zoom step (ThreadLayer).
 *   causes      solid, 1.6      the strongest link: one moment brings about another
 *   same-scene  dotted, 2.2 (round caps)  lives meeting in one scene
 *   fork        long dash, 1.4   a telling branches away
 *   merge       dash-dot, 1.4   two stories fused
 *   elaborated  short dash, 1.2   a later telling expands
 *   trimmed     fine dot, 1   an edition drops material
 */
export const crossThreadStyle: Record<ThreadKind, ThreadStyle> = {
  causes: { dash: null, width: 1.6, colour: palette.centre },
  "same-scene": { dash: "0.5 4", width: 2.2, colour: palette.centre },
  fork: { dash: "8 5", width: 1.4, colour: palette.centre },
  merge: { dash: "9 3 1.5 3", width: 1.4, colour: palette.centre },
  elaborated: { dash: "5 3", width: 1.2, colour: palette.centre },
  trimmed: { dash: "1.5 3", width: 1, colour: palette.centre },
};

/** Context threads: thin and dashed, in the context kind's colour. */
export function contextThreadStyle(kind: ContextKind): ThreadStyle {
  return { dash: "3 4", width: 1, colour: contextKindColour[kind] };
}

interface Endpoint {
  x: number;
  y: number;
  size: number;
  sector: string | null;
  isCentre: boolean;
}

const f = (n: number) => n.toFixed(2);

/** A stable offset in [-36, 36] world units from a thread id (FNV-1a), so reloads draw the same wheel. */
function spreadFor(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (((h >>> 0) % 1000) / 1000 - 0.5) * 72;
}

function quad(p: Point, c: Point, q: Point, ps: number, qs: number): { d: string; mid: Point; box: Box } {
  // Trim each end along the direction toward the control point, so the curve starts
  // on the edge of the node's mark.
  const trim = (from: Point, toward: Point, by: number): Point => {
    const dx = toward.x - from.x;
    const dy = toward.y - from.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-9 || by <= 0) return from;
    const k = Math.min(by, len * 0.9) / len;
    return { x: from.x + dx * k, y: from.y + dy * k };
  };
  const a = trim(p, c, ps);
  const b = trim(q, c, qs);
  const mid = { x: 0.25 * a.x + 0.5 * c.x + 0.25 * b.x, y: 0.25 * a.y + 0.5 * c.y + 0.25 * b.y };
  const box = {
    minX: Math.min(a.x, c.x, b.x),
    minY: Math.min(a.y, c.y, b.y),
    maxX: Math.max(a.x, c.x, b.x),
    maxY: Math.max(a.y, c.y, b.y),
  };
  return { d: `M${f(a.x)} ${f(a.y)} Q${f(c.x)} ${f(c.y)} ${f(b.x)} ${f(b.y)}`, mid, box };
}

/** Control point offset perpendicular to p->q by `bow` times the length (positive = left of travel). */
function sideControl(p: Point, q: Point, bow: number): Point {
  const mx = (p.x + q.x) / 2;
  const my = (p.y + q.y) / 2;
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  return { x: mx - dy * bow, y: my + dx * bow };
}

function crossControl(p: Endpoint, q: Endpoint, layout: Layout, spread = 0): Point {
  const mx = (p.x + q.x) / 2;
  const my = (p.y + q.y) / 2;
  const len = Math.hypot(q.x - p.x, q.y - p.y);
  if (p.isCentre || q.isCentre) return sideControl(p, q, 0.12);
  const m = Math.hypot(mx, my);
  if (p.sector !== null && p.sector === q.sector) {
    // Same sector: bow gently outward.
    if (m < 1e-9) return sideControl(p, q, 0.15);
    const out = 0.18 * len;
    return { x: mx + (mx / m) * out, y: my + (my / m) * out };
  }
  // Different sectors: bow toward the centre. The curve's apex (t = 0.5) is
  // (mid + control) / 2. Its radius is spread across the open annulus between the
  // character band and the moments ring by how far apart the two ends are: nearly
  // opposite ends dip close to the band, neighbours stay near the moments ring. A
  // single floor radius would bundle every long thread into one dense ring just
  // outside the band. A small per-thread offset keeps parallel threads apart.
  const floor = layout.rings.bandOuter + 40;
  const ceiling = Math.max(floor, layout.rings.moments - 140);
  const outer = Math.max(Math.hypot(p.x, p.y), Math.hypot(q.x, q.y), 1e-9);
  const near = Math.min(1, m / outer);
  const apexR = Math.max(floor, Math.min(ceiling, floor + (ceiling - floor) * near + spread));
  let ux: number;
  let uy: number;
  if (m > 1e-6) {
    ux = mx / m;
    uy = my / m;
  } else {
    // Exactly opposite: swing to the left of travel (deterministic).
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    ux = -dy / (len || 1);
    uy = dx / (len || 1);
  }
  return { x: 2 * apexR * ux - mx, y: 2 * apexR * uy - my };
}

export function layoutThreads(
  layout: Layout,
  contextNodes: ContextNode[],
  threads: { from: string; to: string; kind: ThreadKind; note?: string }[],
  contexts: Context[],
): { paths: ThreadPath[]; missing: string[] } {
  const ends = new Map<string, Endpoint>();
  for (const n of layout.nodes)
    ends.set(n.id, { x: n.x, y: n.y, size: n.size, sector: n.sector, isCentre: n.kind === "centre" });
  for (const n of contextNodes) ends.set(n.id, { x: n.x, y: n.y, size: n.size, sector: n.sector, isCentre: false });

  const paths: ThreadPath[] = [];
  const missing: string[] = [];
  const seen = new Set<string>();
  const push = (p: ThreadPath) => {
    let id = p.id;
    for (let k = 2; seen.has(id); k++) id = `${p.id}#${k}`;
    seen.add(id);
    paths.push({ ...p, id });
  };

  for (const t of threads) {
    const id = `${t.from}->${t.to}:${t.kind}`;
    const p = ends.get(t.from);
    const q = ends.get(t.to);
    if (!p || !q) {
      missing.push(id);
      continue;
    }
    const c = crossControl(p, q, layout, spreadFor(id));
    const { d, mid, box } = quad(p, c, q, p.size, q.size);
    push({
      id,
      from: t.from,
      to: t.to,
      kind: t.kind,
      ...(t.note !== undefined ? { note: t.note } : {}),
      d,
      category: "cross",
      style: { ...crossThreadStyle[t.kind] },
      mid,
      box,
    });
  }

  for (const ctx of contexts) {
    for (const momentId of ctx.causes) {
      const id = `${ctx.id}->${momentId}:context`;
      const p = ends.get(ctx.id);
      const q = ends.get(momentId);
      if (!p || !q) {
        missing.push(id);
        continue;
      }
      // Gentle curve, bowing clockwise or anticlockwise depending on which side of
      // the halo node the moment lies, so threads from one context fan apart.
      const cross = p.x * q.y - p.y * q.x;
      const c = sideControl(p, q, cross >= 0 ? 0.1 : -0.1);
      const { d, mid, box } = quad(p, c, q, p.size, q.size);
      push({
        id,
        from: ctx.id,
        to: momentId,
        kind: "context",
        contextKind: ctx.kind,
        note: ctx.title,
        d,
        category: "context",
        style: contextThreadStyle(ctx.kind),
        mid,
        box,
      });
    }
  }

  return { paths, missing };
}
