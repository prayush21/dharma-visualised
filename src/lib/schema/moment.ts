import { z } from "zod";
import { Citation, Id, Status, checkCitationStatus } from "./common";

/** The kinds of dharma a character can act on. Extend as content grows. */
export const DutyKind = z.enum([
  "loyalty-to-friend",
  "vow",
  "duty-to-throne",
  "warrior-code",
  "duty-as-son",
  "duty-as-wife",
  "duty-as-mother",
  "duty-as-elder",
  "generosity",
  "truth",
  "obedience-to-elders",
  "protection-of-the-vulnerable",
  "honour",
  "gratitude",
  "duty-as-king",
  "duty-as-teacher",
  "duty-as-student",
  "duty-as-brother",
  "duty-as-husband",
  "duty-as-father",
  "compassion",
  "non-violence",
  "justice",
  "hospitality",
  "devotion",
  "renunciation",
]);
export type DutyKind = z.infer<typeof DutyKind>;

export const Duty = z.strictObject({
  kind: DutyKind,
  note: z.string().min(1),
});

/** How the epic itself treats the act. Never a verdict of our own. */
export const TextStance = z.enum(["endorsed", "contested", "open"]);

export const DharmaLens = z.strictObject({
  dutyInvoked: Duty,
  competingDuty: Duty,
  intent: z.string().min(1),
  action: z.string().min(1),
  contextRevealed: z.strictObject({
    summary: z.string().min(1),
    /** Context node ids (vows, curses, boons...) that reframe this moment. */
    contextIds: z.array(z.string()).default([]),
  }),
  consequence: z.string().min(1),
  stance: z.strictObject({
    value: TextStance,
    note: z.string().min(1),
  }),
});
export type DharmaLens = z.infer<typeof DharmaLens>;

export const Moment = z
  .strictObject({
    id: Id,
    /** The character whose sector this moment sits in. Must be in characterIds. */
    sector: Id,
    characterIds: z.array(Id).min(1),
    title: z.string().min(1),
    summary: z.string().min(1),
    citation: Citation,
    status: Status,
    /** Position in the story within its sector; lower is earlier. */
    storyOrder: z.number().int().nonnegative(),
    lens: DharmaLens,
  })
  .superRefine((m, ctx) => {
    checkCitationStatus(m.citation, m.status, ctx, ["citation"]);
    if (!m.characterIds.includes(m.sector))
      ctx.addIssue({ code: "custom", message: "sector must be one of characterIds", path: ["sector"] });
    if (m.citation.kind !== "vyasa")
      ctx.addIssue({ code: "custom", message: "moments are Vyasa's decision points; cite Vyasa", path: ["citation", "kind"] });
  });
export type Moment = z.infer<typeof Moment>;

export const Moments = z.array(Moment);
