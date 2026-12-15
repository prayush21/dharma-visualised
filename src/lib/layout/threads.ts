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
import type { Point } from "./geometry";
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
}

/**
 * Cross-thread styles. All vermilion (#B23A1E) per the brief.
 *   causes      solid, 2.4      the strongest link: one moment brings about another
 *   same-scene  dotted "1 6", 3 (draw with round caps)  lives meeting in one scene
 *   fork        long dash "10 6", 2   a telling branches away
 *   merge       dash-dot "12 4 2 4", 2   two stories fused
 *   elaborated  short dash "6 4", 1.6   a later telling expands
 *   trimmed     fine dot "2 4", 1.3   an edition drops material
 */
export const crossThreadStyle: Record<ThreadKind, ThreadStyle> = {
  causes: { dash: null, width: 2.4, colour: palette.centre },
  "same-scene": { dash: "1 6", width: 3, colour: palette.centre },
  fork: { dash: "10 6", width: 2, colour: palette.centre },
  merge: { dash: "12 4 2 4", width: 2, colour: palette.centre },
  elaborated: { dash: "6 4", width: 1.6, colour: palette.centre },
  trimmed: { dash: "2 4", width: 1.3, colour: palette.centre },
};

/** Context threads: thin and dashed, in the context kind's colour. */
export function contextThreadStyle(kind: ContextKind): ThreadStyle {
  return { dash: "4 5", width: 1.2, colour: contextKindColour[kind] };
}

interface Endpoint {
  x: number;
  y: number;
  size: number;
  sector: string | null;
  isCentre: boolean;
}

const f = (n: number) => n.toFixed(2);

function quad(p: Point, c: Point, q: Point, ps: number, qs: number): { d: string; mid: Point } {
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
  return { d: `M${f(a.x)} ${f(a.y)} Q${f(c.x)} ${f(c.y)} ${f(b.x)} ${f(b.y)}`, mid };
}

/** Control point offset perpendicular to p->q by `bow` times the length (positive = left of travel). */
function sideControl(p: Point, q: Point, bow: number): Point {
  const mx = (p.x + q.x) / 2;
  const my = (p.y + q.y) / 2;
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  return { x: mx - dy * bow, y: my + dx * bow };
}

function crossControl(p: Endpoint, q: Endpoint, layout: Layout): Point {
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
  // (mid + control) / 2; aim it at a fraction of the midpoint's radius, but keep it
  // outside the character band so the thread does not cut through the centre.
  const floor = layout.rings.bandOuter + 30;
  const apexR = Math.max(m * 0.45, floor);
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
    const c = crossControl(p, q, layout);
    const { d, mid } = quad(p, c, q, p.size, q.size);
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
      const { d, mid } = quad(p, c, q, p.size, q.size);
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
      });
    }
  }

  return { paths, missing };
}
