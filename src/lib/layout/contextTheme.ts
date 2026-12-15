import type { ContextKind } from "@/lib/schema";

/**
 * One hue per kind of context in the outer halo. Tuned for the cream ground
 * (#FBF4E6, at least 3:1 contrast for marks and thin threads) and kept apart from
 * Vyasa indigo #23306B, vermilion #B23A1E, saffron #D98324 and the source-layer
 * hues in src/lib/theme.ts, so a context thread never reads as a telling or a
 * cross-thread.
 */
export const contextKindColour: Record<ContextKind, string> = {
  vow: "#0F6E6E", // deep teal: a binding promise
  curse: "#8C1C3C", // wine
  boon: "#A07F0A", // old gold
  "past-life": "#B0507F", // rose
  debt: "#56692A", // olive
  friendship: "#2F7FB0", // cerulean
};

export const contextKindLabel: Record<ContextKind, string> = {
  vow: "Vow",
  curse: "Curse",
  boon: "Boon",
  "past-life": "Past life",
  debt: "Debt",
  friendship: "Friendship",
};
