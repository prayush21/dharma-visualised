import { z } from "zod";

/** Kebab-case ids, unique across every collection so threads can point at any node. */
export const Id = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "ids must be kebab-case");

/** The single centre node of the wheel. Reserved; no collection may use it. */
export const CENTRE_ID = "centre" as const;

export const HexColour = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, "colours must be #RRGGBB");

/**
 * How far a claim has been checked.
 * - core: checked against the cited source, with a full locator.
 * - verify: plausible but not yet checked by a human. Vyasa citations stay parva-only.
 * - popular-memory: widely believed or retold, but not found in Vyasa's text.
 */
export const Status = z.enum(["core", "verify", "popular-memory"]);
export type Status = z.infer<typeof Status>;

/** The eighteen parvas, spelled as in Ganguli's table of contents. */
export const Parva = z.enum([
  "Adi",
  "Sabha",
  "Vana",
  "Virata",
  "Udyoga",
  "Bhishma",
  "Drona",
  "Karna",
  "Shalya",
  "Sauptika",
  "Stri",
  "Shanti",
  "Anushasana",
  "Ashvamedhika",
  "Ashramavasika",
  "Mausala",
  "Mahaprasthanika",
  "Svargarohana",
]);
export type Parva = z.infer<typeof Parva>;

/** A citation into Vyasa's text. Section numbers are only allowed once verified. */
export const VyasaCitation = z.strictObject({
  kind: z.literal("vyasa"),
  /** ganguli: K.M. Ganguli translation (vulgate based). critical-edition: BORI CE. */
  edition: z.enum(["ganguli", "critical-edition"]),
  parva: Parva,
  subParva: z.string().min(1).optional(),
  /** Ganguli section number, or CE adhyaya(.verse). */
  section: z.string().min(1).optional(),
  note: z.string().min(1).optional(),
});

/** A citation into a later work: a play, a regional epic, a novel, a TV series. */
export const WorkCitation = z.strictObject({
  kind: z.literal("work"),
  work: z.string().min(1),
  author: z.string().min(1).optional(),
  /** Free text date, e.g. "1952" or "c. 8th century". Only state what is known. */
  date: z.string().min(1).optional(),
  language: z.string().min(1).optional(),
  /** Act, canto, chapter or episode. Required for status "core". */
  locator: z.string().min(1).optional(),
  note: z.string().min(1).optional(),
});

/** No textual source: oral tradition or common belief. Say where it circulates. */
export const PopularCitation = z.strictObject({
  kind: z.literal("popular"),
  note: z.string().min(1),
});

export const Citation = z.discriminatedUnion("kind", [
  VyasaCitation,
  WorkCitation,
  PopularCitation,
]);
export type Citation = z.infer<typeof Citation>;

/**
 * The sourcing rules from the brief, enforced on every (citation, status) pair:
 * - "core" needs a precise locator (a section for Vyasa, a locator for a work).
 * - "verify" Vyasa citations cite the parva only: no sub-parva, no section.
 * - a "popular" citation can never be "core".
 */
export function checkCitationStatus(
  citation: Citation,
  status: Status,
  ctx: z.RefinementCtx,
  path: (string | number)[] = [],
) {
  const issue = (message: string) =>
    ctx.addIssue({ code: "custom", message, path });

  if (status === "core") {
    if (citation.kind === "vyasa" && !citation.section)
      issue('status "core" needs a verified section; otherwise use "verify" and cite only the parva');
    if (citation.kind === "work" && !citation.locator)
      issue('status "core" needs a locator (act, canto, chapter, episode)');
    if (citation.kind === "popular")
      issue('a popular citation cannot have status "core"');
  }
  if (status === "verify" && citation.kind === "vyasa") {
    if (citation.section || citation.subParva)
      issue('status "verify" must cite only the parva (drop subParva and section until verified)');
  }
}
