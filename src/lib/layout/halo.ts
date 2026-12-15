/**
 * The outer halo: vows, curses, boons, past lives, debts and friendships, placed on
 * a ring outside the last telling lane. Like the rest of the wheel, every position
 * is computed from the data.
 *
 * Each context prefers the circular mean of the angles of the moments it causes
 * (falling back to its first character's sector). Neighbours are then spread
 * around their preferred angles so no two sit closer than a minimum chord, and the
 * halo grows outward if they cannot fit.
 */
import type { Context, ContextKind } from "@/lib/schema";
import { contextKindColour } from "./contextTheme";
import { TAU, extendBox, polar, type Box } from "./geometry";
import { LAYOUT, type LabelSide, type Layout } from "./radial";

export interface ContextNode {
  id: string;
  kind: "context";
  contextKind: ContextKind;
  x: number;
  y: number;
  angle: number;
  r: number;
  size: number;
  /** First characterId that owns a sector, else null. */
  sector: string | null;
  parent: null;
  label: string;
  colour: string;
  labelSide: LabelSide;
  /** Continues the layout's reading order. */
  order: number;
  /** The angle the context would sit at with no neighbours (for tests and debugging). */
  preferredAngle: number;
}

export interface HaloLayout {
  nodes: ContextNode[];
  /** Radius of the halo ring. */
  ring: number;
  /** Layout box grown to include the halo and its labels (for wheel framing). */
  box: Box;
}

/** Tunable constants, in world units. Exported for tests. */
export const HALO = {
  /** Gap between the outer telling lane (or moments ring) and the halo, leaving room for labels. */
  offset: 220,
  /** Minimum centre-to-centre chord between neighbouring halo nodes. */
  minSpacing: 90,
  size: 10,
  /** Radius growth per attempt when the halo is too crowded. */
  growth: 1.08,
  /** A context whose mean cause angle is further than this (radians) from every cause is re-anchored. */
  maxDrift: 0.35,
} as const;

function labelSideFor(angle: number): LabelSide {
  const s = Math.sin(angle);
  if (Math.abs(s) < 0.35) return Math.cos(angle) > 0 ? "top" : "bottom";
  return s > 0 ? "right" : "left";
}

/** Normalise to [0, TAU). */
const norm = (a: number) => ((a % TAU) + TAU) % TAU;
const angDist = (a: number, b: number) => {
  const d = norm(a - b);
  return Math.min(d, TAU - d);
};
type LayoutNodeLike = { angle: number; sector: string | null; kind: string };

/** Angular gap that gives a chord of `spacing` on a ring of radius r. */
function gapFor(spacing: number, r: number): number {
  const s = spacing / (2 * r);
  return s >= 1 ? Math.PI : 2 * Math.asin(s);
}

/**
 * Least-squares placement of sorted positions on a line with a minimum gap,
 * via isotonic regression (pool adjacent violators) on p[i] - i * gap.
 */
function spreadLine(pref: number[], gap: number): number[] {
  const n = pref.length;
  const blocks: { sum: number; count: number }[] = [];
  for (let i = 0; i < n; i++) {
    blocks.push({ sum: pref[i] - i * gap, count: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1];
      const a = blocks[blocks.length - 2];
      if (a.sum / a.count <= b.sum / b.count) break;
      blocks.pop();
      a.sum += b.sum;
      a.count += b.count;
    }
  }
  const out: number[] = [];
  for (const b of blocks) for (let k = 0; k < b.count; k++) out.push(b.sum / b.count + out.length * gap);
  return out;
}

/**
 * Spread angles around a circle so neighbours are at least `gap` apart.
 * Returns null if the spread does not close around the circle.
 */
function spreadCircle(sortedPref: number[], gap: number): number[] | null {
  const n = sortedPref.length;
  if (n === 0) return [];
  if (n === 1) return [sortedPref[0]];
  if (n * gap > TAU + 1e-9) return null;
  // Cut the circle at the largest gap between neighbouring preferences, then unroll.
  let cut = 0;
  let widest = -1;
  for (let i = 0; i < n; i++) {
    const next = i === n - 1 ? sortedPref[0] + TAU : sortedPref[i + 1];
    const g = next - sortedPref[i];
    if (g > widest + 1e-12) {
      widest = g;
      cut = (i + 1) % n;
    }
  }
  const unrolled: number[] = [];
  for (let k = 0; k < n; k++) {
    const i = (cut + k) % n;
    unrolled.push(sortedPref[i] + (i < cut ? TAU : 0));
  }
  const placed = spreadLine(unrolled, gap);
  if (placed[n - 1] - placed[0] > TAU - gap + 1e-9) return null;
  const out = new Array<number>(n);
  for (let k = 0; k < n; k++) out[(cut + k) % n] = placed[k];
  return out;
}

export function layoutContexts(layout: Layout, contexts: Context[]): HaloLayout {
  const byId = new Map(layout.nodes.map((n) => [n.id, n]));
  const sectorMid = new Map(layout.sectors.map((s) => [s.id, s.mid]));
  const outer = layout.rings.tellings.length > 0 ? layout.rings.tellings[layout.rings.tellings.length - 1] : layout.rings.moments;
  const baseRing = outer + HALO.offset;

  const items = contexts.map((c) => {
    let sx = 0;
    let sy = 0;
    let count = 0;
    for (const id of c.causes) {
      const n = byId.get(id);
      if (!n || n.kind === "centre") continue;
      sx += Math.sin(n.angle);
      sy += Math.cos(n.angle);
      count++;
    }
    const sector = c.characterIds.find((id) => sectorMid.has(id)) ?? null;
    let pref: number;
    if (count > 0 && Math.hypot(sx, sy) > 1e-6 * count) {
      pref = Math.atan2(sx, sy);
      // Causes spread round the wheel can average to an angle far from all of them.
      // Then anchor on the causes in the context's own sector (or the caused moment
      // nearest that sector), so the node stays beside a moment it explains.
      const caused = c.causes.map((id) => byId.get(id)).filter((n) => n && n.kind !== "centre") as LayoutNodeLike[];
      if (Math.min(...caused.map((n) => angDist(n.angle, pref))) > HALO.maxDrift) {
        const own = caused.filter((n) => n.sector === sector);
        if (own.length) {
          pref = Math.atan2(
            own.reduce((a, n) => a + Math.sin(n.angle), 0),
            own.reduce((a, n) => a + Math.cos(n.angle), 0),
          );
        } else {
          const mid = sector ? sectorMid.get(sector)! : pref;
          pref = caused.reduce((best, n) => (angDist(n.angle, mid) < angDist(best.angle, mid) ? n : best)).angle;
        }
      }
    } else if (count > 0) {
      // Causes cancel out exactly: use the first caused moment.
      pref = byId.get(c.causes.find((id) => byId.has(id) && byId.get(id)!.kind !== "centre")!)!.angle;
    } else pref = sector ? sectorMid.get(sector)! : 0;
    return { context: c, pref: norm(pref), sector };
  });

  // Deterministic order around the circle: preferred angle, then id.
  const sorted = [...items].sort((a, b) => a.pref - b.pref || (a.context.id < b.context.id ? -1 : 1));
  const prefs = sorted.map((s) => s.pref);

  let ring = baseRing;
  if (sorted.length > 1) {
    // The ring must at least hold n nodes evenly spaced.
    ring = Math.max(ring, HALO.minSpacing / (2 * Math.sin(Math.PI / sorted.length)));
  }
  let angles = spreadCircle(prefs, gapFor(HALO.minSpacing, ring));
  for (let tries = 0; !angles && tries < 200; tries++) {
    ring *= HALO.growth;
    angles = spreadCircle(prefs, gapFor(HALO.minSpacing, ring));
  }
  // Last resort (never expected): even spacing, which always fits by construction.
  if (!angles) angles = prefs.map((_, i) => prefs[0] + (i * TAU) / prefs.length);

  const lastOrder = layout.nodes.reduce((m, n) => Math.max(m, n.order), -1);
  const nodes: ContextNode[] = sorted.map((s, i) => {
    const angle = norm(angles![i]);
    const p = polar(ring, angle);
    return {
      id: s.context.id,
      kind: "context",
      contextKind: s.context.kind,
      x: p.x,
      y: p.y,
      angle,
      r: ring,
      size: HALO.size,
      sector: s.sector,
      parent: null,
      label: s.context.title,
      colour: contextKindColour[s.context.kind],
      labelSide: labelSideFor(angle),
      order: 0,
      preferredAngle: s.pref,
    };
  });
  // Reading order follows the circle clockwise from the top.
  [...nodes]
    .sort((a, b) => a.angle - b.angle || (a.id < b.id ? -1 : 1))
    .forEach((n, i) => (n.order = lastOrder + 1 + i));
  nodes.sort((a, b) => a.order - b.order);

  const box = contexts.length > 0 ? extendBox(layout.box, { x: 0, y: 0 }, ring + LAYOUT.labelMargin) : layout.box;
  return { nodes, ring, box };
}
