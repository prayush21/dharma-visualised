/**
 * The guided journey: view models built on the server from the validated data, the
 * pure state machine the canvas runs ("decide, then reveal"), and the geometry for
 * the narrated path drawn on the wheel. No DOM, so all of it is tested in node.
 */
import type { Dataset } from "@/lib/data/validate";
import type {
  CharacterRef,
  ContextRef,
  DetailKind,
  DutyView,
  NodeDetail,
  StanceValue,
  TellingRef,
} from "@/lib/detail";
import type { Box, Point } from "@/lib/layout/geometry";
import type { Status } from "@/lib/schema";

// ---- view models -----------------------------------------------------------------

/** What the viewer chose at a crossroads. "subtle" is Bhishma's answer: I cannot decide. */
export type Choice = "invoked" | "competing" | "subtle";

export interface Crossroads {
  /** Whose crossroads this is: the moment's sector character. */
  character: CharacterRef;
  invoked: DutyView;
  competing: DutyView;
}

interface Sourcing {
  citation: string;
  status: Status;
  statusLabel: string;
}

/** One layer of a stop, revealed in order. */
export type JourneyLayer =
  | ({ key: "happened"; title: string; summary: string; action: string } & Sourcing)
  | { key: "intent"; title: string; text: string }
  | { key: "context"; title: string; text: string; contexts: ContextRef[] }
  | { key: "consequence"; title: string; text: string }
  | {
      key: "stance";
      title: string;
      value: StanceValue;
      label: string;
      explain: string;
      note: string;
      tellings: TellingRef[];
    }
  | ({ key: "intro"; title: string; quote: string; speaker: string; paragraphs: string[] } & Sourcing)
  | ({ key: "summary"; title: string; text: string } & Partial<Sourcing>);

export type JourneyLayerKey = JourneyLayer["key"];

export interface JourneyStopView {
  id: string;
  nodeId: string;
  kind: DetailKind;
  /** Position in the journey, from 0. */
  index: number;
  camera: { frame: "node" | "sector" | "wheel"; zoom: number };
  narration: string;
  /** Short line above the title: "Karna, a moment in Vyasa". */
  eyebrow: string;
  title: string;
  accent: string;
  /** Present when the stop asks the viewer to judge before the reveal. */
  crossroads: Crossroads | null;
  layers: JourneyLayer[];
  /** Context nodes to light on the wheel once the context layer is revealed. */
  contextIds: string[];
}

export interface JourneyView {
  title: string;
  stops: JourneyStopView[];
}

export const stanceExplain: Record<StanceValue, string> = {
  endorsed: "The text presents this as in accord with dharma.",
  contested: "Voices inside the text disagree.",
  open: "The text leaves the question unresolved.",
};

const CENTRE_ACCENT = "#B23A1E";
const VYASA_ACCENT = "#23306B";

/**
 * Resolve every journey stop into what the journey panel shows. `details` is the
 * output of buildDetails, so the journey and the detail panel always agree.
 */
export function buildJourney(data: Dataset, details: Record<string, NodeDetail>): JourneyView {
  const stops = data.journey.stops.map((s, index): JourneyStopView => {
    const d = details[s.nodeId];
    const base = {
      id: s.id,
      nodeId: s.nodeId,
      kind: d.kind,
      index,
      camera: { frame: s.camera.frame, zoom: s.camera.zoom },
      narration: s.narration,
      title: d.title,
    };
    switch (d.kind) {
      case "centre":
        return {
          ...base,
          eyebrow: "The centre",
          title: d.quote,
          accent: CENTRE_ACCENT,
          crossroads: null,
          contextIds: [],
          layers: [
            {
              key: "intro",
              title: "Where the journey begins",
              quote: d.quote,
              speaker: d.speaker,
              paragraphs: d.intro,
              citation: d.citation,
              status: d.status,
              statusLabel: d.statusLabel,
            },
          ],
        };
      case "moment": {
        const character = d.characters.find((c) => c.id === d.sector) ?? d.characters[0];
        const l = d.lens;
        return {
          ...base,
          eyebrow: `${character.name}, a moment in Vyasa`,
          accent: character.colour,
          // The schema allows decideFirst only on moments, so the lens is always there.
          crossroads: s.decideFirst ? { character, invoked: l.dutyInvoked, competing: l.competingDuty } : null,
          contextIds: l.contextRevealed.contexts.map((c) => c.id),
          layers: [
            {
              key: "happened",
              title: "What happened",
              summary: d.summary,
              action: l.action,
              citation: d.citation,
              status: d.status,
              statusLabel: d.statusLabel,
            },
            { key: "intent", title: "The intent", text: l.intent },
            {
              key: "context",
              title: "Context revealed later",
              text: l.contextRevealed.summary,
              contexts: l.contextRevealed.contexts,
            },
            { key: "consequence", title: "What followed", text: l.consequence },
            {
              key: "stance",
              title: "How the text treats it",
              value: l.stance.value,
              label: l.stance.label,
              explain: stanceExplain[l.stance.value],
              note: l.stance.note,
              tellings: d.tellings,
            },
          ],
        };
      }
      case "context":
        return {
          ...base,
          eyebrow: `Context: ${d.contextKindLabel}`,
          accent: VYASA_ACCENT,
          crossroads: null,
          contextIds: [d.id],
          layers: [
            {
              key: "summary",
              title: d.characters.map((c) => c.name).join(", ") || "Context",
              text: d.summary,
              citation: d.citation,
              status: d.status,
              statusLabel: d.statusLabel,
            },
          ],
        };
      case "telling":
        return {
          ...base,
          eyebrow: `Telling, ${d.layerLabel}`,
          accent: d.layerColour,
          crossroads: null,
          contextIds: [],
          layers: [
            {
              key: "summary",
              title: `Retells ${d.moment.title}`,
              text: d.summary,
              citation: d.citation,
              status: d.status,
              statusLabel: d.statusLabel,
            },
          ],
        };
      case "character":
        return {
          ...base,
          eyebrow: "Character",
          accent: d.colour,
          crossroads: null,
          contextIds: [],
          layers: [{ key: "summary", title: d.title, text: d.epithet }],
        };
    }
  });
  return { title: data.journey.title, stops };
}

// ---- state machine ------------------------------------------------------------------

/**
 * - idle: never started
 * - active: the journey panel is open at `index`
 * - paused: the viewer left to explore freely; resuming returns to the same place
 * - done: past the last stop; the closing summary shows
 */
export type JourneyStatus = "idle" | "active" | "paused" | "done";

export interface JourneyState {
  status: JourneyStatus;
  index: number;
  /** Layers shown per stop id. 0 on a crossroads stop means the viewer is still deciding. */
  revealed: Record<string, number>;
  /** The viewer's judgement per crossroads stop id. */
  choices: Record<string, Choice>;
}

export type JourneyAction =
  | { type: "start"; index?: number }
  | { type: "goto"; index: number }
  | { type: "decide"; choice: Choice }
  | { type: "next" }
  | { type: "prev" }
  | { type: "revealAll" }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "exit" }
  | { type: "restart" };

export const initialJourneyState: JourneyState = { status: "idle", index: 0, revealed: {}, choices: {} };

/** Layers a stop opens with: none at an undecided crossroads, otherwise the first. */
export function openingLayers(stop: JourneyStopView, state: Pick<JourneyState, "choices">): number {
  return stop.crossroads && !state.choices[stop.id] ? 0 : 1;
}

/** Layers currently shown for a stop. */
export function shownLayers(stop: JourneyStopView, state: JourneyState): number {
  return Math.min(stop.layers.length, state.revealed[stop.id] ?? openingLayers(stop, state));
}

/** True while the stop is waiting for the viewer's judgement. */
export function isDeciding(stop: JourneyStopView, state: JourneyState): boolean {
  return stop.crossroads !== null && !state.choices[stop.id];
}

/** True once every layer of the stop is visible. */
export function isFullyRevealed(stop: JourneyStopView, state: JourneyState): boolean {
  return !isDeciding(stop, state) && shownLayers(stop, state) >= stop.layers.length;
}

function arrive(state: JourneyState, stops: readonly JourneyStopView[], index: number): JourneyState {
  const i = Math.max(0, Math.min(stops.length - 1, index));
  const stop = stops[i];
  const revealed =
    state.revealed[stop.id] === undefined
      ? { ...state.revealed, [stop.id]: openingLayers(stop, state) }
      : state.revealed;
  return { ...state, status: "active", index: i, revealed };
}

export function journeyReducer(
  stops: readonly JourneyStopView[],
  state: JourneyState,
  action: JourneyAction,
): JourneyState {
  if (stops.length === 0) return state;
  const stop = stops[state.index];
  switch (action.type) {
    case "start":
      return arrive(state, stops, action.index ?? 0);
    case "goto":
      return arrive(state, stops, action.index);
    case "restart":
      return arrive(initialJourneyState, stops, 0);
    case "decide": {
      // A judgement is final once made: the reveal is a response to it.
      if (state.status !== "active" || !stop.crossroads || state.choices[stop.id]) return state;
      const shown = Math.max(1, state.revealed[stop.id] ?? 0);
      return {
        ...state,
        choices: { ...state.choices, [stop.id]: action.choice },
        revealed: { ...state.revealed, [stop.id]: shown },
      };
    }
    case "next": {
      if (state.status === "done") return state;
      if (state.status !== "active") return arrive(state, stops, state.index);
      // A crossroads is passed by deciding, not by "next".
      if (isDeciding(stop, state)) return state;
      const shown = shownLayers(stop, state);
      if (shown < stop.layers.length) {
        return { ...state, revealed: { ...state.revealed, [stop.id]: shown + 1 } };
      }
      if (state.index >= stops.length - 1) return { ...state, status: "done" };
      return arrive(state, stops, state.index + 1);
    }
    case "prev":
      if (state.status === "done") return arrive(state, stops, stops.length - 1);
      if (state.index === 0) return state;
      return arrive(state, stops, state.index - 1);
    case "revealAll":
      if (isDeciding(stop, state)) return state;
      return { ...state, revealed: { ...state.revealed, [stop.id]: stop.layers.length } };
    case "pause":
      return state.status === "active" || state.status === "done" ? { ...state, status: "paused" } : state;
    case "resume":
      return state.status === "paused" ? arrive(state, stops, state.index) : state;
    case "exit":
      return { ...initialJourneyState };
  }
}

/** The viewer's judgements next to the text's stance, for the closing summary. */
export interface JudgementRow {
  stopId: string;
  title: string;
  character: CharacterRef;
  choice: Choice | null;
  /** The duty the viewer leaned toward, or null for "subtle" or no choice. */
  leanedToward: DutyView | null;
  invoked: DutyView;
  competing: DutyView;
  stance: { value: StanceValue; label: string; note: string };
}

export function judgements(stops: readonly JourneyStopView[], state: JourneyState): JudgementRow[] {
  return stops.flatMap((s): JudgementRow[] => {
    if (!s.crossroads) return [];
    const stance = s.layers.find((l) => l.key === "stance");
    if (!stance || stance.key !== "stance") return [];
    const choice = state.choices[s.id] ?? null;
    return [
      {
        stopId: s.id,
        title: s.title,
        character: s.crossroads.character,
        choice,
        leanedToward:
          choice === "invoked" ? s.crossroads.invoked : choice === "competing" ? s.crossroads.competing : null,
        invoked: s.crossroads.invoked,
        competing: s.crossroads.competing,
        stance: { value: stance.value, label: stance.label, note: stance.note },
      },
    ];
  });
}

// ---- deep links ---------------------------------------------------------------------

const HASH_PREFIX = "#journey/";

export function journeyHash(stopId: string): string {
  return `${HASH_PREFIX}${stopId}`;
}

/** Stop index named by a location hash, or null. "#journey" alone means the first stop. */
export function stopIndexFromHash(hash: string, stops: readonly JourneyStopView[]): number | null {
  if (hash === "#journey") return 0;
  if (!hash.startsWith(HASH_PREFIX)) return null;
  const id = decodeURIComponent(hash.slice(HASH_PREFIX.length));
  const i = stops.findIndex((s) => s.id === id);
  return i >= 0 ? i : null;
}

// ---- path geometry ------------------------------------------------------------------

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * One gently curved segment per leg of the journey. Each leg bows away from the
 * centre of the wheel, so the path reads as a walk around the mandala instead of a
 * line cutting through it. Legs that start and end on the same point (a return to
 * the centre from the centre) are skipped and come back as null.
 */
export function journeyLegs(points: readonly Point[], bend = 0.2): (string | null)[] {
  const legs: (string | null)[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) {
      legs.push(null);
      continue;
    }
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    let nx = -dy / len;
    let ny = dx / len;
    // Bow outward: the normal should point away from the wheel's centre (0, 0).
    if (nx * mid.x + ny * mid.y < 0) {
      nx = -nx;
      ny = -ny;
    }
    const c = { x: mid.x + nx * len * bend, y: mid.y + ny * len * bend };
    legs.push(`M${r2(a.x)} ${r2(a.y)} Q${r2(c.x)} ${r2(c.y)} ${r2(b.x)} ${r2(b.y)}`);
  }
  return legs;
}

/** Bounding box around several points, each padded by `pad`. */
export function boxAroundPoints(points: readonly Point[], pad: number): Box | null {
  if (points.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x - pad);
    minY = Math.min(minY, p.y - pad);
    maxX = Math.max(maxX, p.x + pad);
    maxY = Math.max(maxY, p.y + pad);
  }
  return { minX, minY, maxX, maxY };
}
