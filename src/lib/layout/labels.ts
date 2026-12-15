/**
 * The label engine: at which zoom each label may appear, so that no two labels
 * ever overlap and no label covers a node mark.
 *
 * Labels live in the camera-scaled overlay but are counter-scaled by
 * `--label-scale = 1 / sqrt(k)`, so a label's world-space size at zoom k is its CSS
 * size / sqrt(k): it shrinks in world space as the camera moves in. Overlap is
 * therefore monotone in k for any fixed set of labels, and testing at the bottom of
 * each zoom bucket is enough for the whole bucket.
 *
 * Placement is greedy over a discrete ladder of zoom levels, in priority order
 * (centre, characters, moments, contexts, tellings; ties by reading order). A label
 * takes the smallest ladder step from which, at every step above, its box is clear
 * of every mark and of every label already placed that is visible at that step.
 * Semantic zoom adds floors: moments are never labelled in "far", tellings and
 * contexts only from "near".
 *
 * Pure and serializable: the server computes the result and the client only
 * compares the current zoom step against it.
 */
import type { Box } from "./geometry";
import type { LabelSide, LayoutNode, LayoutNodeKind } from "./radial";
import { LABEL_STYLE, labelSize, nameScale, type LabelKind } from "./text";

/** Zoom levels the engine tests, geometric from 0.15 to 6. */
export const ZOOM_LADDER: readonly number[] = Array.from({ length: 18 }, (_, i) => 0.15 * Math.pow(6 / 0.15, i / 17));

/**
 * Semantic zoom, as ladder steps:
 *   far   (step < MID)   the wheel, sectors, character names and the centre;
 *                        moments as unlabelled marks, tellings and contexts faint
 *   mid   (MID..NEAR-1)  moment labels, cross-threads
 *   near  (step >= NEAR) telling and context labels, context threads at full strength
 */
export const LOD_STEP = { mid: 4, near: 7 } as const;
export type Lod = "far" | "mid" | "near";

/** Zoom at which each level begins (about 0.36 and 0.69). */
export const LOD_ZOOM = { mid: ZOOM_LADDER[LOD_STEP.mid], near: ZOOM_LADDER[LOD_STEP.near] } as const;

/** Value for a label that never fits (not expected: at the top step labels are small). */
export const LABEL_NEVER = 1e6;

/** Index of the highest ladder step at or below k; -1 below the ladder. */
export function zoomStep(k: number): number {
  let s = -1;
  for (let i = 0; i < ZOOM_LADDER.length; i++) if (ZOOM_LADDER[i] <= k * (1 + 1e-9)) s = i;
  return s;
}

export function lodForStep(step: number): Lod {
  return step >= LOD_STEP.near ? "near" : step >= LOD_STEP.mid ? "mid" : "far";
}

/** Step a label with this min zoom appears at (LABEL_NEVER maps past the ladder). */
export function labelStep(minZoom: number): number {
  return minZoom >= LABEL_NEVER ? ZOOM_LADDER.length : zoomStep(minZoom);
}

const FLOOR_STEP: Record<LayoutNodeKind, number> = {
  centre: -1,
  character: -1,
  moment: LOD_STEP.mid,
  context: LOD_STEP.near,
  telling: LOD_STEP.near,
};

const PRIORITY: Record<LayoutNodeKind, number> = { centre: 0, character: 1, moment: 2, context: 3, telling: 4 };

/** The node fields the engine reads; layout nodes and halo context nodes both fit. */
export type LabelNode = Pick<LayoutNode, "id" | "kind" | "x" | "y" | "angle" | "size" | "parent" | "label" | "labelSide">;

/** Hit radius of a node button in world units, a little larger than the mark. */
export function hitRadius(n: Pick<LayoutNode, "kind" | "size">): number {
  if (n.kind === "centre") return n.size;
  if (n.kind === "character") return 30;
  return n.size + 6;
}

/**
 * Label placement tuned for legibility on top of the layout's default:
 * - moment labels sit beside their mark unless the moment is almost straight above
 *   or below the centre, since neighbours near 12 and 6 o'clock are too close for
 *   stacked labels;
 * - a telling straight outward from a side-labelled moment puts its label above or
 *   below its dot, so it does not run into the moment's label.
 */
export function labelSides(nodes: readonly LabelNode[]): Map<string, LabelSide> {
  const sides = new Map<string, LabelSide>();
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const vertical = (a: number): LabelSide => (Math.cos(a) > 0 ? "top" : "bottom");
  for (const n of nodes) {
    if (n.kind === "moment") {
      const s = Math.sin(n.angle);
      sides.set(n.id, Math.abs(s) < 0.12 ? vertical(n.angle) : s > 0 ? "right" : "left");
    }
  }
  for (const n of nodes) {
    if (n.kind === "moment") continue;
    if (n.kind !== "telling") {
      sides.set(n.id, n.labelSide);
      continue;
    }
    const parent = n.parent ? byId.get(n.parent) : undefined;
    const parentSide = parent ? sides.get(parent.id) : undefined;
    const sideways = n.labelSide === "left" || n.labelSide === "right";
    const inLine = parent && Math.abs(n.angle - parent.angle) < 0.03;
    sides.set(n.id, sideways && inLine && parentSide === n.labelSide ? vertical(n.angle) : n.labelSide);
  }
  return sides;
}

/** Clear space kept around each label, in CSS px before the label scale. */
const LABEL_PAD = 2;

/** World-space box of a node's label at zoom k, or null for the centre (its quote sits inside the disk). */
export function labelBox(n: LabelNode, side: LabelSide, k: number): Box | null {
  if (n.kind === "centre") return null;
  const style = LABEL_STYLE[n.kind as LabelKind];
  const { width, height } = labelSize(n.label, style);
  const s = n.kind === "character" ? nameScale(k) : 1 / Math.sqrt(k);
  const w = (width + LABEL_PAD * 2) * s;
  const h = (height + LABEL_PAD * 2) * s;
  const r = hitRadius(n);
  // Offsets match the CSS: 3px beside the button, 1px above or below it.
  switch (side) {
    case "right":
      return { minX: n.x + r + 3 - LABEL_PAD * s, maxX: n.x + r + 3 - LABEL_PAD * s + w, minY: n.y - h / 2, maxY: n.y + h / 2 };
    case "left":
      return { minX: n.x - r - 3 + LABEL_PAD * s - w, maxX: n.x - r - 3 + LABEL_PAD * s, minY: n.y - h / 2, maxY: n.y + h / 2 };
    case "top":
      return { minX: n.x - w / 2, maxX: n.x + w / 2, minY: n.y - r - 1 + LABEL_PAD * s - h, maxY: n.y - r - 1 + LABEL_PAD * s };
    case "bottom":
      return { minX: n.x - w / 2, maxX: n.x + w / 2, minY: n.y + r + 1 - LABEL_PAD * s, maxY: n.y + r + 1 - LABEL_PAD * s + h };
    case "centre":
      return { minX: n.x - w / 2, maxX: n.x + w / 2, minY: n.y - h / 2, maxY: n.y + h / 2 };
  }
}

/** The drawn mark of a node as a box (the centre includes its outer ring); characters draw none. */
export function markBox(n: LabelNode): Box | null {
  if (n.kind === "character") return null;
  const r = n.kind === "centre" ? n.size + 8 : n.size + 1.5;
  return { minX: n.x - r, maxX: n.x + r, minY: n.y - r, maxY: n.y + r };
}

export function boxesOverlap(a: Box, b: Box): boolean {
  return a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
}

/** Sides to try for a label, preferred first. Centre and names stay centred. */
function candidateSides(n: LabelNode, preferred: LabelSide): LabelSide[] {
  if (n.kind === "centre" || n.kind === "character") return [preferred];
  const all: LabelSide[] = [preferred, "top", "bottom", "right", "left"];
  return all.filter((s, i) => all.indexOf(s) === i);
}

export interface LabelPlan {
  /** Smallest zoom at which each label shows, by node id (0 = always). */
  zoom: Record<string, number>;
  /** The side each label sits on, by node id. */
  side: Record<string, LabelSide>;
}

/**
 * Where and from which zoom each node's label is shown. The centre and character
 * names are always shown (0): the band is sized so names never collide (see
 * radial.ts), and the quote sits inside its disk. Every other label tries its
 * preferred side first, then the others, and keeps the side that lets it appear
 * earliest (the preferred side on a tie).
 */
export function planLabels(
  nodes: readonly LabelNode[],
  preferred: ReadonlyMap<string, LabelSide> = labelSides(nodes),
): LabelPlan {
  const steps = ZOOM_LADDER.length;
  const marks = nodes.map((n) => ({ id: n.id, box: markBox(n) })).filter((m) => m.box !== null) as {
    id: string;
    box: Box;
  }[];

  const ordered = nodes
    .map((n, i) => ({ n, i }))
    .sort((a, b) => PRIORITY[a.n.kind] - PRIORITY[b.n.kind] || a.i - b.i)
    .map((x) => x.n);

  /** Labels placed so far, with their box at each step. */
  const placed: { minStep: number; boxes: (Box | null)[] }[] = [];
  const zoom: Record<string, number> = {};
  const side: Record<string, LabelSide> = {};

  for (const n of ordered) {
    const pref = preferred.get(n.id) ?? n.labelSide;
    const floor = FLOOR_STEP[n.kind];
    if (floor < 0) {
      placed.push({ minStep: -1, boxes: ZOOM_LADDER.map((k) => labelBox(n, pref, k)) });
      zoom[n.id] = 0;
      side[n.id] = pref;
      continue;
    }
    let best: { side: LabelSide; minStep: number; boxes: (Box | null)[] } | null = null;
    for (const candidate of candidateSides(n, pref)) {
      const boxes = ZOOM_LADDER.map((k) => labelBox(n, candidate, k));
      const clearAt = (step: number): boolean => {
        const b = boxes[step];
        if (!b) return true;
        for (const m of marks) if (m.id !== n.id && boxesOverlap(b, m.box)) return false;
        for (const p of placed) {
          if (p.minStep > step) continue;
          const pb = p.boxes[step];
          if (pb && boxesOverlap(b, pb)) return false;
        }
        return true;
      };
      let minStep = steps;
      for (let s = steps - 1; s >= floor; s--) {
        if (!clearAt(s)) break;
        minStep = s;
      }
      if (!best || minStep < best.minStep) best = { side: candidate, minStep, boxes };
      if (minStep === floor) break; // cannot do better than the floor
    }
    placed.push({ minStep: best!.minStep, boxes: best!.boxes });
    zoom[n.id] = best!.minStep < steps ? ZOOM_LADDER[best!.minStep] : LABEL_NEVER;
    side[n.id] = best!.side;
  }
  return { zoom, side };
}

/** Just the zoom part of planLabels: the smallest zoom at which each label shows. */
export function computeLabelZoom(nodes: readonly LabelNode[]): Record<string, number> {
  return planLabels(nodes).zoom;
}

/**
 * CSS that shows a label once the surface's zoom step reaches its min step. One
 * rule per step, so a zoom-bucket change is a single attribute write on the surface.
 */
export function labelStepCss(): string {
  const rules: string[] = [];
  for (let s = 0; s < ZOOM_LADDER.length; s++) {
    const shown = Array.from({ length: s + 1 }, (_, j) => `[data-min-step="${j}"]`).join(",");
    rules.push(`.mandala-surface[data-zoom-step="${s}"] .node__label:is(${shown}){opacity:1;visibility:visible}`);
  }
  return rules.join("\n");
}
