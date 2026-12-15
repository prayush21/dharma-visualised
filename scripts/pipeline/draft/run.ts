/**
 * One drafting run for one character: retrieve passages, draft moments,
 * draft tellings, critique, assemble, validate. No fs here, so the whole
 * run can be tested with a scripted drafter.
 */
import type { Character, Moment, Parva, Telling } from "../../../src/lib/schema";
import { DataValidationError, validateData, type Dataset } from "../../../src/lib/data/validate";
import type { GanguliSection, PassageHit } from "../ganguli/types";
import { aliasesFor, searchSections } from "../ganguli/search";
import { assembleMoments, assembleTellings, takenIds, type Rejection, type ReviewItem } from "./assemble";
import type { Drafter } from "./llm";
import { buildPassages, type Passage } from "./passages";
import {
  critiqueSystem,
  critiqueUser,
  momentSystem,
  momentUser,
  planSystem,
  planUser,
  tellingSystem,
  tellingUser,
} from "./prompts";
import { Critique, EpisodePlan, MomentBatch, TellingBatch } from "./schema";

/** Words that tend to sit near decision points; they lift a section's score. */
export const DECISION_TERMS = [
  "dharma", "duty", "duties", "righteous", "righteousness", "morality", "virtue", "sin", "sinful",
  "vow", "promise", "pledge", "oath", "curse", "boon", "truth", "honour", "refuse", "refused",
  "obey", "friend", "friendship", "gratitude", "shame",
];

export interface DraftOptions {
  characterId: string;
  /** Needed only when the character is not in characters.json yet. */
  characterName?: string;
  moments: number;
  tellingsPerMoment: number;
  /** Existing moment ids to draft tellings for, as well as the new moments. */
  tellingsFor?: string[];
  parvas?: Parva[];
  /** Extra search terms. */
  terms?: string[];
  maxSections?: number;
  critique?: boolean;
  /** Ask the model to name episodes first and search for each (default true). */
  scout?: boolean;
}

/** Adi Parva 1 and 2 summarise the whole epic and mention everyone; they make poor evidence. */
export const SUMMARY_SECTIONS = new Set(["adi-1", "adi-2"]);

/**
 * Retrieval in two passes. A broad pass ranks sections that mention the
 * character near words about duty. A scouted pass, when a plan is given,
 * searches each named episode inside its parva. Hits are merged, best first.
 */
export function retrieve(
  corpus: GanguliSection[],
  aliases: string[],
  opts: Pick<DraftOptions, "parvas" | "terms" | "maxSections">,
  plan?: EpisodePlan,
): PassageHit[] {
  const pool = corpus.filter((s) => !SUMMARY_SECTIONS.has(s.key));
  const limit = opts.maxSections ?? 30;
  const scouted: PassageHit[] = [];
  for (const ep of plan?.episodes ?? []) {
    if (opts.parvas && !opts.parvas.includes(ep.parva)) continue;
    scouted.push(
      ...searchSections(pool, { all: [aliases], any: ep.searchTerms, parvas: [ep.parva] }, { limit: 2, requiredWeight: 0.35 }),
    );
  }
  const broad = searchSections(
    pool,
    { all: [aliases], any: [...DECISION_TERMS, ...(opts.terms ?? [])], parvas: opts.parvas },
    { limit, requiredWeight: 0.35, perParva: 6 },
  );
  const seen = new Set<string>();
  const merged: PassageHit[] = [];
  // Scouted hits first (they target decision scenes), then fill from the broad pass.
  for (const h of [...scouted, ...broad]) {
    if (seen.has(h.section.key) || merged.length >= limit) continue;
    seen.add(h.section.key);
    merged.push(h);
  }
  return merged;
}

export interface DraftResult {
  character: Character;
  plan?: EpisodePlan;
  newCharacter: boolean;
  passages: Passage[];
  moments: Moment[];
  tellings: Telling[];
  review: ReviewItem[];
  rejected: Rejection[];
  /** Problems validating drafts merged into the dataset. Empty when all is well. */
  problems: string[];
}

export function resolveCharacter(dataset: Dataset, id: string, name?: string): { character: Character; isNew: boolean } {
  const found = dataset.characters.find((c) => c.id === id);
  if (found) return { character: found, isNew: false };
  if (!name) throw new Error(`"${id}" is not in data/characters.json; pass --name to draft for a new character`);
  const sectorOrder = Math.max(-1, ...dataset.characters.map((c) => c.sectorOrder)) + 1;
  return {
    character: { id, name, epithet: "Epithet to be written by a reviewer", sectorOrder, colour: "#777777" },
    isNew: true,
  };
}

export async function runDraft(dataset: Dataset, corpus: GanguliSection[], drafter: Drafter, opts: DraftOptions): Promise<DraftResult> {
  const { character, isNew } = resolveCharacter(dataset, opts.characterId, opts.characterName);
  const aliases = [...new Set([...aliasesFor(character.id), character.name])];
  const characters = isNew ? [...dataset.characters, character] : dataset.characters;
  const characterIds = new Set(characters.map((c) => c.id));
  const taken = takenIds(dataset);
  if (isNew) taken.add(character.id);

  const existing = dataset.moments.filter((m) => m.characterIds.includes(character.id));
  let plan: EpisodePlan | undefined;
  if (opts.moments > 0 && opts.scout !== false) {
    plan = await drafter.complete({
      label: `plan:${character.id}`,
      system: planSystem(),
      user: planUser({ character, aliases, count: opts.moments + 3, existing }),
      schema: EpisodePlan,
    });
  }
  const hits = retrieve(corpus, aliases, opts, plan);
  if (!hits.length) throw new Error(`no Ganguli sections mention ${aliases.join(" / ")}${opts.parvas ? ` in ${opts.parvas.join(", ")}` : ""}`);
  const passages = buildPassages(hits, aliases);

  const review: ReviewItem[] = [];
  const rejected: Rejection[] = [];
  let moments: Moment[] = [];
  if (opts.moments > 0) {
    const batch = await drafter.complete({
      label: `moments:${character.id}`,
      system: momentSystem(),
      user: momentUser({
        character,
        aliases,
        count: opts.moments,
        characters,
        existing,
        contexts: dataset.contexts,
        passages,
      }),
      schema: MomentBatch,
    });
    const a = assembleMoments({ drafts: batch.moments, passages, character, dataset, characterIds, taken });
    moments = a.items;
    review.push(...a.review);
    rejected.push(...a.rejected);
  }

  let tellings: Telling[] = [];
  const unknown = (opts.tellingsFor ?? []).filter((id) => !dataset.moments.some((m) => m.id === id));
  if (unknown.length) throw new Error(`unknown moment id(s) for --tellings-for: ${unknown.join(", ")}`);
  const targets = [...moments, ...dataset.moments.filter((m) => opts.tellingsFor?.includes(m.id))];
  if (opts.tellingsPerMoment > 0 && targets.length) {
    const batch = await drafter.complete({
      label: `tellings:${character.id}`,
      system: tellingSystem(),
      user: tellingUser({ moments: targets, perMoment: opts.tellingsPerMoment, existing: dataset.tellings, passages }),
      schema: TellingBatch,
    });
    const momentIds = new Set([...dataset.moments, ...moments].map((m) => m.id));
    const a = assembleTellings({ drafts: batch.tellings, passages, momentIds, taken });
    tellings = a.items;
    review.push(...a.review);
    rejected.push(...a.rejected);
  }

  if (opts.critique !== false && (moments.length || tellings.length)) {
    const result = await drafter.complete({
      label: `critique:${character.id}`,
      system: critiqueSystem(),
      user: critiqueUser({
        drafts: { moments, tellings, existingTitles: dataset.moments.filter((m) => m.sector === character.id).map((m) => m.title) },
        passages,
      }),
      schema: Critique,
    });
    const byId = new Map(review.map((r) => [r.id, r]));
    for (const issue of result.issues) {
      const item = byId.get(issue.id);
      if (item) item.critique.push({ severity: issue.severity, category: issue.category, note: issue.note });
    }
  }

  let problems: string[] = [];
  try {
    validateData({
      ...dataset,
      characters,
      moments: [...dataset.moments, ...moments],
      tellings: [...dataset.tellings, ...tellings],
    });
  } catch (e) {
    if (e instanceof DataValidationError) problems = e.problems;
    else throw e;
  }

  return { character, plan, newCharacter: isNew, passages, moments, tellings, review, rejected, problems };
}
