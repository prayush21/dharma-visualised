import { z } from "zod";
import { Citation, Status, checkCitationStatus } from "./common";

/** The thesis at the centre of the wheel. */
export const Centre = z
  .strictObject({
    quote: z.string().min(1),
    speaker: z.string().min(1),
    citation: Citation,
    status: Status,
    /** Short introduction shown when the centre is opened. Paragraphs. */
    intro: z.array(z.string().min(1)).min(1),
  })
  .superRefine((c, ctx) => checkCitationStatus(c.citation, c.status, ctx, ["citation"]));
export type Centre = z.infer<typeof Centre>;
