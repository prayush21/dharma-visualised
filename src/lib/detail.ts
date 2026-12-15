/**
 * Detail view models for the panel that opens when a node is selected.
 * Everything here is plain JSON so a Server Component can hand it to a client component.
 */
import type { Dataset } from "@/lib/data/validate";
import { formatCitation } from "@/lib/format";
import { CENTRE_ID, type ContextKind, type DutyKind, type SourceLayer, type Status, type ThreadKind } from "@/lib/schema";
import { layerColour, layerLabel, statusLabel } from "@/lib/theme";

export type DetailKind = "centre" | "character" | "moment" | "telling" | "context";
export type VyasaPresenceValue = "present" | "vulgate-only" | "absent" | "unclear";
export type StanceValue = "endorsed" | "contested" | "open";

export interface NodeRef {
  id: string;
  title: string;
}

export interface CharacterRef {
  id: string;
  name: string;
  colour: string;
}

export interface ContextRef {
  id: string;
  title: string;
  kind: ContextKind;
  kindLabel: string;
}

export interface LayerInfo {
  layer: SourceLayer;
  layerLabel: string;
  layerColour: string;
}

export interface TellingRef extends LayerInfo {
  id: string;
  work: string;
  vyasaPresence: VyasaPresenceValue | null;
}

export interface RelatedThread {
  /** The node at the other end of the thread. */
  otherId: string;
  otherTitle: string;
  otherKind: DetailKind;
  /** Short qualifier that tells the other node apart, e.g. "Telling of The disrobing". */
  otherContext: string;
  /** "out" when this node is the thread's `from`, "in" when it is the `to`. */
  direction: "out" | "in";
  kind: ThreadKind;
  note: string;
}

export interface DutyView {
  kind: DutyKind;
  /** Humanised, e.g. "loyalty to friend". */
  kindLabel: string;
  note: string;
}

export interface LensView {
  dutyInvoked: DutyView;
  competingDuty: DutyView;
  intent: string;
  action: string;
  contextRevealed: { summary: string; contexts: ContextRef[] };
  consequence: string;
  stance: { value: StanceValue; label: string; note: string };
}

interface DetailBase {
  id: string;
  title: string;
  threads: RelatedThread[];
}

interface Sourced {
  citation: string;
  status: Status;
  statusLabel: string;
}

export interface CentreDetail extends DetailBase, Sourced {
  kind: "centre";
  quote: string;
  speaker: string;
  intro: string[];
}

export interface CharacterDetail extends DetailBase {
  kind: "character";
  epithet: string;
  colour: string;
  /** The character's own sector, in story order. */
  moments: NodeRef[];
}

export interface MomentDetail extends DetailBase, Sourced {
  kind: "moment";
  summary: string;
  sector: string;
  characters: CharacterRef[];
  lens: LensView;
  tellings: TellingRef[];
  /** Contexts that cause this moment (contexts[].causes plus the lens), deduped. */
  causes: ContextRef[];
}

export interface TellingDetail extends DetailBase, Sourced, LayerInfo {
  kind: "telling";
  work: string;
  summary: string;
  moment: NodeRef;
  vyasaPresence: VyasaPresenceValue | null;
}

export interface ContextDetail extends DetailBase, Sourced {
  kind: "context";
  contextKind: ContextKind;
  contextKindLabel: string;
  summary: string;
  characters: CharacterRef[];
  causes: NodeRef[];
}

export type NodeDetail = CentreDetail | CharacterDetail | MomentDetail | TellingDetail | ContextDetail;

/** "loyalty-to-friend" -> "loyalty to friend". */
export function humanise(kebab: string): string {
  return kebab.replace(/-/g, " ");
}

export const stanceLabel: Record<StanceValue, string> = {
  endorsed: "Endorsed",
  contested: "Contested",
  open: "Left open",
};

/** What each stance value means, said of the text and never of us. */
export const stanceExplain: Record<StanceValue, string> = {
  endorsed: "The text presents this as in accord with dharma.",
  contested: "Voices inside the text disagree.",
  open: "The text leaves the question unresolved.",
};

/** Thread kinds read from this node's side ("out") or the other node's side ("in"). */
export const threadPhrase: Record<ThreadKind, { out: string; in: string }> = {
  causes: { out: "Leads to", in: "Caused by" },
  "same-scene": { out: "Same scene", in: "Same scene" },
  fork: { out: "Branches into", in: "Branches from" },
  merge: { out: "Merged with", in: "Merged with" },
  trimmed: { out: "Drops", in: "Dropped by" },
  elaborated: { out: "Elaborated in", in: "Elaborates" },
};

/** Flags for a telling's relation to Vyasa. "present" needs no flag. */
export const presenceLabel: Partial<Record<VyasaPresenceValue, string>> = {
  absent: "Not in Vyasa",
  "vulgate-only": "Vulgate only",
  unclear: "Presence in Vyasa unclear",
};

export function buildDetails(data: Dataset): Record<string, NodeDetail> {
  const momentTitle = new Map(data.moments.map((m) => [m.id, m.title]));
  const characterName = new Map(data.characters.map((c) => [c.id, c.name]));
  const titles = new Map<string, { title: string; kind: DetailKind; context: string }>();
  titles.set(CENTRE_ID, { title: data.centre.quote, kind: "centre", context: "The centre" });
  for (const c of data.characters) titles.set(c.id, { title: c.name, kind: "character", context: "Character" });
  for (const m of data.moments)
    titles.set(m.id, { title: m.title, kind: "moment", context: `Moment, ${characterName.get(m.sector) ?? m.sector}` });
  for (const t of data.tellings)
    titles.set(t.id, {
      title: t.work,
      kind: "telling",
      context: `${layerLabel[t.layer]} telling of ${momentTitle.get(t.momentId) ?? t.momentId}`,
    });
  for (const c of data.contexts)
    titles.set(c.id, { title: c.title, kind: "context", context: `Context: ${humanise(c.kind)}` });

  const characterById = new Map(data.characters.map((c) => [c.id, c]));
  const contextById = new Map(data.contexts.map((c) => [c.id, c]));

  const charRef = (id: string): CharacterRef => {
    const c = characterById.get(id);
    return { id, name: c?.name ?? id, colour: c?.colour ?? "#6E6A64" };
  };
  const contextRef = (id: string): ContextRef | null => {
    const c = contextById.get(id);
    return c ? { id, title: c.title, kind: c.kind, kindLabel: humanise(c.kind) } : null;
  };
  const momentRef = (id: string): NodeRef => ({ id, title: momentTitle.get(id) ?? id });
  const layerInfo = (layer: SourceLayer): LayerInfo => ({
    layer,
    layerLabel: layerLabel[layer],
    layerColour: layerColour[layer],
  });
  const sourced = (s: { citation: Parameters<typeof formatCitation>[0]; status: Status }): Sourced => ({
    citation: formatCitation(s.citation),
    status: s.status,
    statusLabel: statusLabel[s.status],
  });
  const duty = (d: { kind: DutyKind; note: string }): DutyView => ({
    kind: d.kind,
    kindLabel: humanise(d.kind),
    note: d.note,
  });

  const threadsFor = (id: string): RelatedThread[] =>
    data.threads.flatMap((t): RelatedThread[] => {
      if (t.from !== id && t.to !== id) return [];
      const direction = t.from === id ? "out" : "in";
      const otherId = direction === "out" ? t.to : t.from;
      const other = titles.get(otherId);
      return [
        {
          otherId,
          otherTitle: other?.title ?? otherId,
          otherKind: other?.kind ?? "moment",
          otherContext: other?.context ?? "",
          direction,
          kind: t.kind,
          note: t.note,
        },
      ];
    });

  const out: Record<string, NodeDetail> = {};

  out[CENTRE_ID] = {
    kind: "centre",
    id: CENTRE_ID,
    title: data.centre.quote,
    quote: data.centre.quote,
    speaker: data.centre.speaker,
    intro: [...data.centre.intro],
    ...sourced(data.centre),
    threads: threadsFor(CENTRE_ID),
  };

  for (const c of data.characters) {
    out[c.id] = {
      kind: "character",
      id: c.id,
      title: c.name,
      epithet: c.epithet,
      colour: c.colour,
      moments: data.moments
        .filter((m) => m.sector === c.id)
        .sort((a, b) => a.storyOrder - b.storyOrder)
        .map((m) => ({ id: m.id, title: m.title })),
      threads: threadsFor(c.id),
    };
  }

  for (const m of data.moments) {
    const causeIds = [
      ...data.contexts.filter((c) => c.causes.includes(m.id)).map((c) => c.id),
      ...m.lens.contextRevealed.contextIds,
    ];
    const l = m.lens;
    out[m.id] = {
      kind: "moment",
      id: m.id,
      title: m.title,
      summary: m.summary,
      sector: m.sector,
      ...sourced(m),
      characters: m.characterIds.map(charRef),
      lens: {
        dutyInvoked: duty(l.dutyInvoked),
        competingDuty: duty(l.competingDuty),
        intent: l.intent,
        action: l.action,
        contextRevealed: {
          summary: l.contextRevealed.summary,
          contexts: l.contextRevealed.contextIds.map(contextRef).filter((c): c is ContextRef => c !== null),
        },
        consequence: l.consequence,
        stance: { value: l.stance.value, label: stanceLabel[l.stance.value], note: l.stance.note },
      },
      tellings: data.tellings
        .filter((t) => t.momentId === m.id)
        .map((t) => ({ id: t.id, work: t.work, ...layerInfo(t.layer), vyasaPresence: t.vyasaPresence ?? null })),
      causes: [...new Set(causeIds)].map(contextRef).filter((c): c is ContextRef => c !== null),
      threads: threadsFor(m.id),
    };
  }

  for (const t of data.tellings) {
    out[t.id] = {
      kind: "telling",
      id: t.id,
      title: t.work,
      work: t.work,
      summary: t.summary,
      ...sourced(t),
      ...layerInfo(t.layer),
      moment: momentRef(t.momentId),
      vyasaPresence: t.vyasaPresence ?? null,
      threads: threadsFor(t.id),
    };
  }

  for (const c of data.contexts) {
    out[c.id] = {
      kind: "context",
      id: c.id,
      title: c.title,
      contextKind: c.kind,
      contextKindLabel: humanise(c.kind),
      summary: c.summary,
      ...sourced(c),
      characters: c.characterIds.map(charRef),
      causes: c.causes.map(momentRef),
      threads: threadsFor(c.id),
    };
  }

  return out;
}
