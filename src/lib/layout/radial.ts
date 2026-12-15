/**
 * The radial layout engine. Every angle and radius is computed from the data, so
 * adding a character, moment or telling re-flows the wheel. Nothing is hand-placed.
 *
 * Rings, from the inside out:
 *   centre   Bhishma's "the way of dharma is subtle"
 *   ring 1   one sector band per character, ordered by sectorOrder, clockwise from the top
 *   ring 2   moments, clockwise in story order within their sector
 *   ring 3   tellings, fanned around the moment they retell
 *
 * Angular space is shared out by weight: a moment with many tellings gets a wider
 * slot, and a sector is as wide as its moments. Ring radii then grow until no two
 * neighbouring nodes are closer than the minimum spacing, so the wheel scales with
 * the content instead of crowding it. The character band moves out too, until every
 * name fits its sector at the largest size names take on screen (see bandMidFor).
 *
 * The output is plain JSON so a Server Component can compute it and hand it to the
 * client canvas.
 */
import type { Centre, Character, Moment, Telling } from "@/lib/schema";
import { CENTRE_ID } from "@/lib/schema";
import { layerColour, palette } from "@/lib/theme";
import {
  TAU,
  boxAround,
  emptyBox,
  extendBox,
  polar,
  wedgeBox,
  wedgePath,
  type Box,
  type Point,
} from "./geometry";
import { LABEL_STYLE, NAME_REF_ZOOM, labelSize } from "./text";

export type LayoutNodeKind = "centre" | "character" | "moment" | "telling" | "context";
export type LabelSide = "centre" | "top" | "bottom" | "left" | "right";

export interface LayoutNode {
  id: string;
  kind: LayoutNodeKind;
  x: number;
  y: number;
  /** Polar position. The centre has r = 0 and angle = 0. */
  angle: number;
  r: number;
  /** Visual radius of the node's mark, in world units. */
  size: number;
  /** Character id of the sector this node sits in; null for the centre. */
  sector: string | null;
  /** The node one ring in (character for a moment, moment for a telling). */
  parent: string | null;
  label: string;
  colour: string;
  /** Where the label sits relative to the mark, so it reads outward from the wheel. */
  labelSide: LabelSide;
  /** Reading order: centre, then each sector's character, moments and their tellings. */
  order: number;
}

export interface LayoutSector {
  id: string;
  name: string;
  colour: string;
  start: number;
  end: number;
  mid: number;
  /** Ring 1 band, where the character's name sits. */
  bandPath: string;
  /** Faint wedge behind the sector's moments and tellings. */
  wedgePath: string;
  box: Box;
}

export interface LayoutLink {
  from: string;
  to: string;
  kind: "spoke" | "telling";
}

export interface LayoutRings {
  centre: number;
  bandInner: number;
  bandOuter: number;
  moments: number;
  /** One radius per telling lane (two lanes when tellings are crowded). */
  tellings: number[];
  /** Radius of the outer context halo, once contexts are placed (see halo.ts). */
  halo?: number;
  /** Outer edge of the wheel including labels. */
  extent: number;
}

export interface Layout {
  nodes: LayoutNode[];
  sectors: LayoutSector[];
  links: LayoutLink[];
  rings: LayoutRings;
  box: Box;
}

export interface LayoutInput {
  centre: Pick<Centre, "quote">;
  characters: Character[];
  moments: Moment[];
  tellings: Telling[];
}

/** Tunable constants, in world units. Exported for tests. */
export const LAYOUT = {
  centreRadius: 250,
  bandInner: 150,
  bandWidth: 56,
  /** Minimum gap between the band and the moments ring. */
  bandToMoments: 150,
  /** Minimum gap between the moments ring and the first telling lane. */
  momentsToTellings: 170,
  /** Distance between the two telling lanes when tellings are staggered. */
  laneGap: 70,
  /** Minimum centre-to-centre distance along a ring. */
  minMomentSpacing: 120,
  minTellingSpacing: 64,
  /** Angular weight of one telling relative to a moment with none. */
  tellingWeight: 0.6,
  /** Empty angle between neighbouring sectors, in slot units. */
  sectorGap: 0.6,
  /** Clear space around each character name, and between the names and the centre disk. */
  namePad: 10,
  /** Clear space between the outer edge of a character name and the moment marks. */
  nameToMoments: 40,
  /** Space reserved outside the last ring for labels. */
  labelMargin: 190,
  momentSize: 13,
  tellingSize: 7,
  characterSize: 22,
} as const;

/** The angular slot a moment needs, in slot units. */
function momentWeight(tellingCount: number): number {
  return Math.max(1, tellingCount * LAYOUT.tellingWeight);
}

/** Half width and half height of a character name, in world units, at its largest (NAME_REF_ZOOM). */
export function nameHalfSize(name: string): { hw: number; hh: number } {
  const { width, height } = labelSize(name, LABEL_STYLE.character);
  const s = 1 / Math.sqrt(NAME_REF_ZOOM);
  return { hw: (width * s) / 2 + LAYOUT.namePad, hh: (height * s) / 2 + LAYOUT.namePad };
}

/** Distance from the origin to the nearest point of an axis-aligned box. */
function boxDistance(cx: number, cy: number, hw: number, hh: number): number {
  const dx = Math.max(0, Math.abs(cx) - hw);
  const dy = Math.max(0, Math.abs(cy) - hh);
  return Math.hypot(dx, dy);
}

/**
 * Radius of the middle of the character band. Names are horizontal and centred on
 * the band at their sector's mid angle. The band moves outward until, at the
 * largest size a name takes on screen, no two names overlap and none covers the
 * centre disk. Two axis-aligned boxes on a circle stop overlapping once they are
 * apart in x or in y, and both gaps grow linearly with the radius, so the bound for
 * each pair is closed form.
 */
function bandMidFor(names: { angle: number; hw: number; hh: number }[]): number {
  let r = LAYOUT.bandInner + LAYOUT.bandWidth / 2;
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const a = names[i];
      const b = names[j];
      const ux = Math.abs(Math.sin(b.angle) - Math.sin(a.angle));
      const uy = Math.abs(Math.cos(b.angle) - Math.cos(a.angle));
      const rx = ux > 1e-9 ? (a.hw + b.hw) / ux : Infinity;
      const ry = uy > 1e-9 ? (a.hh + b.hh) / uy : Infinity;
      const need = Math.min(rx, ry);
      if (Number.isFinite(need)) r = Math.max(r, need);
    }
  }
  const clear = LAYOUT.centreRadius + 8 + LAYOUT.namePad;
  for (const n of names) {
    const dist = (radius: number) => {
      const p = polar(radius, n.angle);
      return boxDistance(p.x, p.y, n.hw, n.hh);
    };
    if (dist(r) >= clear) continue;
    // The box moves straight outward, so its distance to the origin only grows: bisect.
    let lo = r;
    let hi = r + n.hw + n.hh + clear;
    for (let it = 0; it < 40; it++) {
      const mid = (lo + hi) / 2;
      if (dist(mid) >= clear) hi = mid;
      else lo = mid;
    }
    r = hi;
  }
  return r;
}

/** Farthest point of a name box from the origin. */
function nameReach(radius: number, n: { angle: number; hw: number; hh: number }): number {
  const p = polar(radius, n.angle);
  return Math.hypot(Math.abs(p.x) + n.hw, Math.abs(p.y) + n.hh);
}

function labelSideFor(angle: number): LabelSide {
  const s = Math.sin(angle);
  if (Math.abs(s) < 0.35) return Math.cos(angle) > 0 ? "top" : "bottom";
  return s > 0 ? "right" : "left";
}

export function computeLayout(input: LayoutInput): Layout {
  const characters = [...input.characters].sort((a, b) => a.sectorOrder - b.sectorOrder);

  const tellingsByMoment = new Map<string, Telling[]>();
  for (const t of input.tellings) {
    const list = tellingsByMoment.get(t.momentId) ?? [];
    list.push(t);
    tellingsByMoment.set(t.momentId, list);
  }

  const momentsBySector = new Map<string, Moment[]>();
  for (const c of characters) momentsBySector.set(c.id, []);
  for (const m of input.moments) momentsBySector.get(m.sector)?.push(m);
  for (const list of momentsBySector.values()) list.sort((a, b) => a.storyOrder - b.storyOrder);

  // 1. Share the circle out in slot units. A character with no moments still gets one slot.
  const sectorWeights = characters.map((c) => {
    const ms = momentsBySector.get(c.id)!;
    const w = ms.reduce((sum, m) => sum + momentWeight(tellingsByMoment.get(m.id)?.length ?? 0), 0);
    return Math.max(1, w);
  });
  const totalUnits =
    sectorWeights.reduce((a, b) => a + b, 0) + (characters.length > 1 ? characters.length * LAYOUT.sectorGap : 0);
  const unit = TAU / totalUnits;
  const gap = characters.length > 1 ? LAYOUT.sectorGap * unit : 0;

  // Angles for each sector and each moment slot, before radii are known.
  interface Slot {
    moment: Moment;
    angle: number;
    width: number;
    tellings: Telling[];
  }
  const sectorAngles: { start: number; end: number }[] = [];
  const slots: Slot[] = [];
  let cursor = -sectorWeights[0] * unit / 2; // the first sector is centred on 12 o'clock
  characters.forEach((c, i) => {
    const start = cursor;
    const end = start + sectorWeights[i] * unit;
    sectorAngles.push({ start, end });
    const ms = momentsBySector.get(c.id)!;
    const used = ms.reduce((s, m) => s + momentWeight(tellingsByMoment.get(m.id)?.length ?? 0), 0);
    let a = start + ((sectorWeights[i] - used) * unit) / 2;
    for (const m of ms) {
      const tellings = tellingsByMoment.get(m.id) ?? [];
      const width = momentWeight(tellings.length) * unit;
      slots.push({ moment: m, angle: a + width / 2, width, tellings });
      a += width;
    }
    cursor = end + gap;
  });

  // 2. Radii grow until neighbours on each ring are far enough apart.
  let minMomentAngle = Infinity;
  for (let i = 0; i < slots.length; i++) {
    const next = slots[(i + 1) % slots.length];
    if (slots.length < 2) break;
    let d = next.angle - slots[i].angle;
    if (d <= 0) d += TAU;
    minMomentAngle = Math.min(minMomentAngle, d);
  }
  const names = characters.map((c, i) => ({
    angle: (sectorAngles[i].start + sectorAngles[i].end) / 2,
    ...nameHalfSize(c.name),
  }));
  const bandMid = bandMidFor(names);
  const bandInner = bandMid - LAYOUT.bandWidth / 2;
  const bandOuter = bandMid + LAYOUT.bandWidth / 2;
  const nameEdge = Math.max(0, ...names.map((n) => nameReach(bandMid, n)));
  const momentsR = Math.max(
    bandOuter + LAYOUT.bandToMoments,
    nameEdge + LAYOUT.nameToMoments + LAYOUT.momentSize,
    Number.isFinite(minMomentAngle) ? LAYOUT.minMomentSpacing / (2 * Math.sin(Math.min(minMomentAngle, Math.PI) / 2)) : 0,
  );

  const tellingStep = LAYOUT.tellingWeight * unit;
  const maxFan = Math.max(0, ...slots.map((s) => s.tellings.length));
  const chordR = (angle: number) => LAYOUT.minTellingSpacing / (2 * Math.sin(Math.min(angle, Math.PI) / 2));
  const oneLaneR = maxFan > 1 ? chordR(tellingStep) : 0;
  const baseTellingR = momentsR + LAYOUT.momentsToTellings;
  let lanes: number[];
  if (oneLaneR <= baseTellingR) {
    lanes = [baseTellingR];
  } else {
    // Stagger into two lanes: neighbours on the same lane are two steps apart.
    const inner = Math.max(baseTellingR, chordR(2 * tellingStep));
    lanes = [inner, inner + LAYOUT.laneGap];
  }
  const outerRing = maxFan > 0 ? lanes[lanes.length - 1] : momentsR;
  const extent = outerRing + LAYOUT.labelMargin;

  // 3. Place nodes.
  const nodes: LayoutNode[] = [];
  const links: LayoutLink[] = [];
  let order = 0;
  let tellingIndex = 0;
  nodes.push({
    id: CENTRE_ID,
    kind: "centre",
    x: 0,
    y: 0,
    angle: 0,
    r: 0,
    size: LAYOUT.centreRadius,
    sector: null,
    parent: null,
    label: input.centre.quote,
    colour: palette.centre,
    labelSide: "centre",
    order: order++,
  });

  const sectors: LayoutSector[] = [];
  characters.forEach((c, i) => {
    const { start, end } = sectorAngles[i];
    const mid = (start + end) / 2;
    sectors.push({
      id: c.id,
      name: c.name,
      colour: c.colour,
      start,
      end,
      mid,
      bandPath: wedgePath(bandInner, bandOuter, start, end),
      wedgePath: wedgePath(bandOuter, outerRing + LAYOUT.labelMargin * 0.4, start, end),
      box: wedgeBox(bandInner, extent, start, end),
    });
    const p = polar(bandMid, mid);
    nodes.push({
      id: c.id,
      kind: "character",
      ...p,
      angle: mid,
      r: bandMid,
      size: LAYOUT.characterSize,
      sector: c.id,
      parent: CENTRE_ID,
      label: c.name,
      colour: c.colour,
      labelSide: "centre",
      order: order++,
    });

    for (const slot of slots.filter((s) => s.moment.sector === c.id)) {
      const mp = polar(momentsR, slot.angle);
      nodes.push({
        id: slot.moment.id,
        kind: "moment",
        ...mp,
        angle: slot.angle,
        r: momentsR,
        size: LAYOUT.momentSize,
        sector: c.id,
        parent: c.id,
        label: slot.moment.title,
        colour: palette.vyasa,
        labelSide: labelSideFor(slot.angle),
        order: order++,
      });
      links.push({ from: c.id, to: slot.moment.id, kind: "spoke" });

      const n = slot.tellings.length;
      slot.tellings.forEach((t, k) => {
        const a = slot.angle + (k - (n - 1) / 2) * tellingStep;
        // Alternate lanes telling by telling around the whole wheel, so neighbours on
        // the same lane are always at least two steps apart.
        const r = lanes[lanes.length > 1 ? tellingIndex % 2 : 0];
        tellingIndex++;
        const tp: Point = polar(r, a);
        nodes.push({
          id: t.id,
          kind: "telling",
          ...tp,
          angle: a,
          r,
          size: LAYOUT.tellingSize,
          sector: c.id,
          parent: slot.moment.id,
          label: t.work,
          colour: layerColour[t.layer],
          labelSide: labelSideFor(a),
          order: order++,
        });
        links.push({ from: slot.moment.id, to: t.id, kind: "telling" });
      });
    }
  });

  let box = emptyBox();
  box = extendBox(box, { x: 0, y: 0 }, extent);

  return {
    nodes,
    sectors,
    links,
    rings: {
      centre: LAYOUT.centreRadius,
      bandInner,
      bandOuter,
      moments: momentsR,
      tellings: maxFan > 0 ? lanes : [],
      extent,
    },
    box,
  };
}

/** How much of the world a "node" framing shows around the node. */
const NODE_FRAME_HALF: Record<LayoutNodeKind, number> = {
  centre: 260,
  character: 300,
  moment: 260,
  telling: 220,
  context: 240,
};

/**
 * World-space box for a camera target. Journey stops and node clicks both use this,
 * so camera targets are resolved by the layout, never written as coordinates.
 */
export function frameBox(layout: Layout, frame: "node" | "sector" | "wheel", nodeId: string): Box {
  if (frame === "wheel") return layout.box;
  const node = layout.nodes.find((n) => n.id === nodeId);
  if (!node) return layout.box;
  if (frame === "sector") {
    const sector = layout.sectors.find((s) => s.id === node.sector);
    return sector ? sector.box : layout.box;
  }
  return boxAround(node, NODE_FRAME_HALF[node.kind]);
}
