import { z } from "zod";
import { Citation, Id, Status, checkCitationStatus } from "./common";

export const SourceLayer = z.enum([
  "vyasa-critical",
  "vulgate",
  "classical",
  "regional",
  "modern-literary",
  "popular",
]);
export type SourceLayer = z.infer<typeof SourceLayer>;

/**
 * Whether the telling's distinctive detail is in Vyasa.
 * Required for the popular layer and for popular-memory claims, so beliefs that
 * are absent from the epic are always flagged.
 */
export const VyasaPresence = z.enum([
  "present",
  "vulgate-only",
  "absent",
  "unclear",
]);

export const Telling = z
  .strictObject({
    id: Id,
    momentId: Id,
    layer: SourceLayer,
    /** Short name of the work or tradition, e.g. "Venisamhara". */
    work: z.string().min(1),
    summary: z.string().min(1),
    citation: Citation,
    status: Status,
    vyasaPresence: VyasaPresence.optional(),
  })
  .superRefine((t, ctx) => {
    checkCitationStatus(t.citation, t.status, ctx, ["citation"]);
    if ((t.layer === "popular" || t.status === "popular-memory") && !t.vyasaPresence)
      ctx.addIssue({
        code: "custom",
        message: "popular tellings must say whether the detail is in Vyasa (vyasaPresence)",
        path: ["vyasaPresence"],
      });
    if (t.layer === "vyasa-critical" && !(t.citation.kind === "vyasa" && t.citation.edition === "critical-edition"))
      ctx.addIssue({ code: "custom", message: "vyasa-critical tellings must cite the Critical Edition", path: ["citation"] });
  });
export type Telling = z.infer<typeof Telling>;

export const Tellings = z.array(Telling);
