import { z } from "zod";
import { Id } from "./common";

/**
 * Camera targets are computed from the layout, never hand-placed.
 * - node: frame the stop's node
 * - sector: frame the whole sector of the node's character
 * - wheel: frame the whole wheel
 * zoom is a multiplier on the computed framing (1 = default fit).
 */
export const CameraTarget = z.strictObject({
  frame: z.enum(["node", "sector", "wheel"]),
  zoom: z.number().positive().max(8).default(1),
});

export const JourneyStop = z.strictObject({
  id: Id,
  nodeId: z.union([Id, z.literal("centre")]),
  camera: CameraTarget,
  narration: z.string().min(1),
  /** "decide, then reveal": ask the viewer to judge before showing the lens. */
  decideFirst: z.boolean().default(false),
});
export type JourneyStop = z.infer<typeof JourneyStop>;

export const Journey = z.strictObject({
  title: z.string().min(1),
  stops: z.array(JourneyStop).min(1),
});
export type Journey = z.infer<typeof Journey>;
