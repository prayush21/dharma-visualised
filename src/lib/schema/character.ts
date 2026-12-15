import { z } from "zod";
import { HexColour, Id } from "./common";

export const Character = z.strictObject({
  id: Id,
  name: z.string().min(1),
  epithet: z.string().min(1),
  /** Position of the character's sector around the wheel, clockwise from the top. */
  sectorOrder: z.number().int().nonnegative(),
  colour: HexColour,
});
export type Character = z.infer<typeof Character>;

export const Characters = z.array(Character).min(1);
