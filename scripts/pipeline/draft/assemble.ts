/**
 * Turn model drafts into items that pass the site's zod schemas, enforcing
 * the sourcing rules in code rather than trusting the model:
 * - every item gets status "verify";
 * - Vyasa citations are built here, parva only, from the passages the
 *   evidence really came from (never a section, never a sub-parva);
 * - every evidence quote must be found verbatim in the full section text,
 *   or it is dropped; a moment with no surviving evidence is rejected;
 * - ids are generated here, kebab-case and unique across the dataset;
 * - unknown character and context ids are dropped and reported;
 * - dashes the house style forbids are rewritten, and reported.
 * Pure: no fs, no network.
 */
import { Moment, Telling, type Character, type Parva } from "../../../src/lib/schema";
import type { Dataset } from "../../../src/lib/data/validate";
import { findQuote } from "../ganguli/search";
import { storyKey, type Passage } from "./passages";
import type { MomentDraft, TellingDraft } from "./schema";

export interface EvidenceRecord {
  passage: string;
  quote: string;
  found: boolean;
  sectionKey?: string;
  parva?: Parva;
  subParva?: string;
  section?: string;
  sourceLine?: { ebook: number; line: number };
  /** The Gutenberg text lost the next heading, so this number is a weak pointer. */
  boundaryUncertain?: boolean;
}

export interface ReviewItem {
  id: string;
  kind: "moment" | "telling";
  title: string;
  evidence: EvidenceRecord[];
  /**
   * Where a reviewer should look first. A candidate from retrieval, NOT a
   * verified citation: it is never written into the item's citation.
   */
  candidateLocator?: { parva: Parva; subParva?: string; section: string; boundaryUncertain?: boolean };
  notes: string[];
  uncertainty: string;
  critique: { severity: "block" | "warn"; category: string; note: string }[];
  /** Filled in by the human reviewer before promote. */
  decision: "pending" | "accept" | "reject";
  /**
   * Filled in by the human reviewer only after checking the printed text.
   * When present on an accepted item, promote marks it "core" with this locator.
   */
  verified: null | { section?: string; subParva?: string; locator?: string; by: string; note?: string };
}

export interface Rejection {
  slug: string;
  kind: "moment" | "telling";
  reasons: string[];
}

export interface Assembled<T> {
  items: T[];
  review: ReviewItem[];
  rejected: Rejection[];
}

/** Lowercase kebab-case from any string. */
export function slugify(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036F]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .split("-")
    .slice(0, 8)
    .join("-");
}

/** Make an id unique against `taken`, adding -2, -3 and so on. Records it as taken. */
export function uniqueId(base: string, taken: Set<string>): string {
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  taken.add(id);
  return id;
}

/** Every id already used in the dataset (plus the reserved centre id). */
export function takenIds(d: Dataset): Set<string> {
  const ids = [...d.characters, ...d.moments, ...d.tellings, ...d.contexts].map((x) => x.id);
  return new Set(["centre", ...ids]);
}

/**
 * Rewrite em and en dashes and double hyphens as the house style asks.
 * Returns the new text and whether anything changed.
 */
export function fixDashes(s: string): { text: string; changed: boolean } {
  const text = s
    .replace(/\s*(?:\u2014|\u2015|--)\s*/g, ", ")
    .replace(/(\d)\s*\u2013\s*(\d)/g, "$1 to $2")
    .replace(/\s+\u2013\s+/g, ", ")
    .replace(/,\s*,/g, ",")
    .replace(/\s+,/g, ",");
  return { text, changed: text !== s };
}

/** Apply fixDashes to every string in a plain object tree. */
function scrub<T>(value: T, changed: { yes: boolean }): T {
  if (typeof value === "string") {
    const r = fixDashes(value);
    if (r.changed) changed.yes = true;
    return r.text as T;
  }
  if (Array.isArray(value)) return value.map((v) => scrub(v, changed)) as T;
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrub(v, changed)])) as T;
  return value;
}

/** Check each quote against the full text of the section its passage came from. */
export function checkEvidence(evidence: { passage: string; quote: string }[], passages: Passage[]): EvidenceRecord[] {
  const byRef = new Map(passages.map((p) => [p.ref, p]));
  return evidence.map((e) => {
    const p = byRef.get(e.passage.trim().toUpperCase());
    if (!p) return { ...e, found: false };
    const s = p.section;
    return {
      ...e,
      found: findQuote(s.text, e.quote),
      sectionKey: s.key,
      parva: s.parva,
      ...(s.subParva ? { subParva: s.subParva } : {}),
      section: s.section,
      sourceLine: s.source,
      ...(s.boundaryUncertain ? { boundaryUncertain: true } : {}),
    };
  });
}

function candidateFrom(found: EvidenceRecord[]): ReviewItem["candidateLocator"] {
  const counts = new Map<string, { n: number; e: EvidenceRecord }>();
  for (const e of found) {
    const c = counts.get(e.sectionKey!) ?? { n: 0, e };
    c.n++;
    counts.set(e.sectionKey!, c);
  }
  const best = [...counts.values()].sort((a, b) => b.n - a.n)[0]?.e;
  if (!best) return undefined;
  return {
    parva: best.parva!,
    ...(best.subParva ? { subParva: best.subParva } : {}),
    section: best.section!,
    ...(best.boundaryUncertain ? { boundaryUncertain: true } : {}),
  };
}

function issuesToStrings(error: { issues: { path: PropertyKey[]; message: string }[] }): string[] {
  return error.issues.map((i) => `${i.path.map(String).join(".") || "(root)"}: ${i.message}`);
}

export function assembleMoments(args: {
  drafts: MomentDraft[];
  passages: Passage[];
  character: Character;
  dataset: Dataset;
  /** Characters that will exist once promoted (dataset plus any new stub). */
  characterIds: Set<string>;
  taken: Set<string>;
}): Assembled<Moment> {
  const { drafts, passages, character, dataset, characterIds, taken } = args;
  const contextIds = new Set(dataset.contexts.map((c) => c.id));
  const byRef = new Map(passages.map((p) => [p.ref, p]));
  const out: Assembled<Moment> = { items: [], review: [], rejected: [] };

  // New moments go after the sector's existing ones, in story order.
  // promote.ts re-sequences the whole sector by parva once items are accepted.
  const existingMax = Math.max(-1, ...dataset.moments.filter((m) => m.sector === character.id).map((m) => m.storyOrder));
  const keyed = drafts.map((d) => {
    const first = d.evidence.map((e) => byRef.get(e.passage.trim().toUpperCase())).find(Boolean);
    return { d, key: first ? storyKey(first.section) : Number.MAX_SAFE_INTEGER };
  });
  keyed.sort((a, b) => a.key - b.key);

  let order = existingMax + 1;
  for (const { d: raw } of keyed) {
    const reasons: string[] = [];
    const notes: string[] = [];
    const dashes = { yes: false };
    const d = scrub(raw, dashes);
    if (dashes.yes) notes.push("Dashes rewritten to commas for house style; check the sentence still reads well.");

    const evidence = checkEvidence(d.evidence, passages);
    const found = evidence.filter((e) => e.found);
    const missing = evidence.filter((e) => !e.found);
    if (missing.length) notes.push(`${missing.length} evidence quote(s) not found verbatim in the text and dropped.`);
    if (!found.length) reasons.push("no evidence quote was found verbatim in the retrieved passages");
    const parvas = [...new Set(found.map((e) => e.parva!))];
    if (parvas.length > 1) reasons.push(`evidence spans several parvas (${parvas.join(", ")})`);

    const others = d.otherCharacterIds.map((c) => slugify(c)).filter((c) => c && c !== character.id);
    const unknownChars = others.filter((c) => !characterIds.has(c));
    if (unknownChars.length) notes.push(`Dropped unknown character ids: ${unknownChars.join(", ")}.`);
    const unknownCtx = d.lens.contextRevealed.contextIds.filter((c) => !contextIds.has(c));
    if (unknownCtx.length) notes.push(`Dropped unknown context ids: ${unknownCtx.join(", ")}.`);

    const slug = slugify(d.slug) || slugify(d.title);
    if (reasons.length) {
      out.rejected.push({ slug, kind: "moment", reasons });
      continue;
    }

    const id = uniqueId(`${character.id}-${slug.replace(new RegExp(`^${character.id}-`), "")}`, taken);
    const candidate: Moment = {
      id,
      sector: character.id,
      characterIds: [character.id, ...new Set(others.filter((c) => characterIds.has(c)))],
      title: d.title.trim(),
      summary: d.summary.trim(),
      citation: { kind: "vyasa", edition: "ganguli", parva: parvas[0] },
      status: "verify",
      storyOrder: order,
      lens: {
        dutyInvoked: d.lens.dutyInvoked,
        competingDuty: d.lens.competingDuty,
        intent: d.lens.intent,
        action: d.lens.action,
        contextRevealed: {
          summary: d.lens.contextRevealed.summary,
          contextIds: d.lens.contextRevealed.contextIds.filter((c) => contextIds.has(c)),
        },
        consequence: d.lens.consequence,
        stance: d.lens.stance,
      },
    };
    const parsed = Moment.safeParse(candidate);
    if (!parsed.success) {
      taken.delete(id);
      out.rejected.push({ slug, kind: "moment", reasons: issuesToStrings(parsed.error) });
      continue;
    }
    order++;
    out.items.push(parsed.data);
    out.review.push({
      id,
      kind: "moment",
      title: candidate.title,
      evidence,
      candidateLocator: candidateFrom(found),
      notes,
      uncertainty: d.uncertainty.trim(),
      critique: [],
      decision: "pending",
      verified: null,
    });
  }
  return out;
}

export function assembleTellings(args: {
  drafts: TellingDraft[];
  passages: Passage[];
  /** Moments a telling may attach to: existing plus newly drafted. */
  momentIds: Set<string>;
  taken: Set<string>;
}): Assembled<Telling> {
  const { drafts, passages, momentIds, taken } = args;
  const out: Assembled<Telling> = { items: [], review: [], rejected: [] };
  for (const raw of drafts) {
    const reasons: string[] = [];
    const notes: string[] = [];
    const dashes = { yes: false };
    const d = scrub(raw, dashes);
    if (dashes.yes) notes.push("Dashes rewritten to commas for house style; check the sentence still reads well.");
    const slug = slugify(d.slug) || slugify(d.work);
    if (!momentIds.has(d.momentId)) reasons.push(`unknown momentId "${d.momentId}"`);
    if (!d.work.trim() || !d.summary.trim()) reasons.push("work and summary are required");

    const evidence = d.layer === "vulgate" ? checkEvidence(d.evidence, passages) : [];
    const found = evidence.filter((e) => e.found);
    let citation: Telling["citation"];
    if (d.layer === "vulgate") {
      const parvas = [...new Set(found.map((e) => e.parva!))];
      if (!found.length) reasons.push("a vulgate telling needs a quote found verbatim in the Ganguli passages");
      if (parvas.length > 1) reasons.push(`evidence spans several parvas (${parvas.join(", ")})`);
      citation = { kind: "vyasa", edition: "ganguli", parva: parvas[0] ?? "Adi", note: "Vulgate passage; check whether the Critical Edition keeps it." };
    } else if (d.layer === "popular" && !d.author.trim()) {
      citation = { kind: "popular", note: `${d.work.trim()}. Where this circulates still needs to be confirmed by a reviewer.` };
    } else {
      citation = {
        kind: "work",
        work: d.work.trim(),
        ...(d.author.trim() ? { author: d.author.trim() } : {}),
        ...(d.date.trim() ? { date: d.date.trim() } : {}),
        ...(d.language.trim() ? { language: d.language.trim() } : {}),
      };
    }
    if (d.evidence.length && d.layer !== "vulgate") notes.push("Model gave evidence for a non-vulgate telling; ignored.");
    if (reasons.length) {
      out.rejected.push({ slug, kind: "telling", reasons });
      continue;
    }

    const id = uniqueId(`telling-${slug.replace(/^telling-/, "")}`, taken);
    const candidate: Telling = {
      id,
      momentId: d.momentId,
      layer: d.layer,
      work: d.work.trim(),
      summary: d.summary.trim(),
      citation,
      status: "verify",
      vyasaPresence: d.vyasaPresence,
    };
    const parsed = Telling.safeParse(candidate);
    if (!parsed.success) {
      taken.delete(id);
      out.rejected.push({ slug, kind: "telling", reasons: issuesToStrings(parsed.error) });
      continue;
    }
    out.items.push(parsed.data);
    out.review.push({
      id,
      kind: "telling",
      title: `${candidate.work} (${candidate.layer})`,
      evidence,
      candidateLocator: candidateFrom(found),
      notes,
      uncertainty: d.uncertainty.trim(),
      critique: [],
      decision: "pending",
      verified: null,
    });
  }
  return out;
}
