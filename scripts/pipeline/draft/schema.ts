/**
 * What the model is asked to return. These shapes are deliberately not the
 * site's schemas: the model never writes ids, statuses or citations. Code
 * builds those from the retrieved passages (see assemble.ts), so a draft can
 * only ever point at text that was really retrieved, at parva level, with
 * status "verify".
 */
import { z } from "zod/v4";
import { DutyKind, SourceLayer, TextStance, VyasaPresence } from "../../../src/lib/schema";

import { Parva } from "../../../src/lib/schema";

/**
 * Scouting step: the model names episodes worth looking at and the words
 * Ganguli would use in them. Only used to steer retrieval; nothing here is
 * ever cited.
 */
export const EpisodePlan = z.object({
  episodes: z.array(
    z.object({
      title: z.string(),
      parva: Parva,
      /** Distinctive words or names likely to appear in Ganguli's English for this scene. */
      searchTerms: z.array(z.string()),
      why: z.string(),
    }),
  ),
});
export type EpisodePlan = z.infer<typeof EpisodePlan>;

export const Evidence = z.object({
  /** Passage label from the prompt, e.g. "P3". */
  passage: z.string(),
  /** Verbatim sentence or clause copied from that passage. */
  quote: z.string(),
});

export const DutyDraft = z.object({ kind: DutyKind, note: z.string() });

export const MomentDraft = z.object({
  /** Short kebab-case slug for the id, without the character prefix. */
  slug: z.string(),
  title: z.string(),
  summary: z.string(),
  /** Other characters present in the decision, as ids from the given list. */
  otherCharacterIds: z.array(z.string()),
  evidence: z.array(Evidence),
  lens: z.object({
    dutyInvoked: DutyDraft,
    competingDuty: DutyDraft,
    intent: z.string(),
    action: z.string(),
    contextRevealed: z.object({
      summary: z.string(),
      /** Existing context ids only. */
      contextIds: z.array(z.string()),
    }),
    consequence: z.string(),
    stance: z.object({ value: TextStance, note: z.string() }),
  }),
  /** Anything the model is unsure of, for the reviewer. Empty string if none. */
  uncertainty: z.string(),
});
export type MomentDraft = z.infer<typeof MomentDraft>;

export const MomentBatch = z.object({ moments: z.array(MomentDraft) });

/** Later tellings. The critical edition layer is not offered: we hold no CE text to check against. */
export const DraftLayer = SourceLayer.exclude(["vyasa-critical"]);

export const TellingDraft = z.object({
  /** Moment id this telling retells, from the list given. */
  momentId: z.string(),
  slug: z.string(),
  layer: DraftLayer,
  work: z.string(),
  author: z.string(),
  /** Only what is known, e.g. "1952" or "c. 15th century". Empty string if unsure. */
  date: z.string(),
  language: z.string(),
  summary: z.string(),
  vyasaPresence: VyasaPresence,
  /** For the vulgate layer only: evidence from the Ganguli passages. */
  evidence: z.array(Evidence),
  uncertainty: z.string(),
});
export type TellingDraft = z.infer<typeof TellingDraft>;

export const TellingBatch = z.object({ tellings: z.array(TellingDraft) });

export const CritiqueIssue = z.object({
  /** Draft id the issue is about. */
  id: z.string(),
  severity: z.enum(["block", "warn"]),
  category: z.enum([
    "unsupported-by-passage",
    "verdict-not-text",
    "flattened-character",
    "wrong-or-doubtful-source",
    "vyasa-presence",
    "duplicate",
    "style",
    "other",
  ]),
  note: z.string(),
});
export type CritiqueIssue = z.infer<typeof CritiqueIssue>;

export const Critique = z.object({ issues: z.array(CritiqueIssue) });
