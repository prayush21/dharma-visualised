import { z } from "zod";
import { Id } from "./common";

/**
 * - fork: a telling branches from the moment in a new direction
 * - merge: two tellings or moments are fused
 * - trimmed: a later edition drops material (e.g. the Critical Edition)
 * - elaborated: a later telling expands the moment
 * - causes: one node helps bring about another
 * - same-scene: the nodes happen in the same scene
 */
export const ThreadKind = z.enum([
  "fork",
  "merge",
  "trimmed",
  "elaborated",
  "causes",
  "same-scene",
]);
export type ThreadKind = z.infer<typeof ThreadKind>;

export const Thread = z
  .strictObject({
    from: z.union([Id, z.literal("centre")]),
    to: z.union([Id, z.literal("centre")]),
    kind: ThreadKind,
    note: z.string().min(1),
  })
  .refine((t) => t.from !== t.to, { message: "a thread cannot connect a node to itself" });
export type Thread = z.infer<typeof Thread>;

export const Threads = z.array(Thread);
