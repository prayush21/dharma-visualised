import { z } from "zod";
import { Citation, Id, Status, checkCitationStatus } from "./common";

export const ContextKind = z.enum([
  "vow",
  "curse",
  "boon",
  "past-life",
  "debt",
  "friendship",
]);
export type ContextKind = z.infer<typeof ContextKind>;

export const Context = z
  .strictObject({
    id: Id,
    kind: ContextKind,
    title: z.string().min(1),
    summary: z.string().min(1),
    citation: Citation,
    status: Status,
    /** Characters this context belongs to (used to anchor it in the outer halo). */
    characterIds: z.array(Id).min(1),
    /** Moment ids this context helps cause. Drawn as context threads. */
    causes: z.array(Id).min(1),
  })
  .superRefine((c, ctx) => checkCitationStatus(c.citation, c.status, ctx, ["citation"]));
export type Context = z.infer<typeof Context>;

export const Contexts = z.array(Context);
