import type { SourceLayer, Status } from "@/lib/schema";

/** Core palette from the brief. Mirrored as CSS variables in globals.css. */
export const palette = {
  ground: "#FBF4E6",
  vyasa: "#23306B",
  centre: "#B23A1E",
  ring: "#D98324",
  ink: "#2A2420",
} as const;

/** One distinct hue per source layer. Tuned for contrast on the cream ground. */
export const layerColour: Record<SourceLayer, string> = {
  "vyasa-critical": "#23306B",
  vulgate: "#4F6BB0",
  classical: "#7B3F8C",
  regional: "#2E7D5B",
  "modern-literary": "#A0522D",
  popular: "#6E6A64",
};

export const layerLabel: Record<SourceLayer, string> = {
  "vyasa-critical": "Vyasa (Critical Edition)",
  vulgate: "Vulgate",
  classical: "Classical",
  regional: "Regional",
  "modern-literary": "Modern literary",
  popular: "Popular",
};

export const statusLabel: Record<Status, string> = {
  core: "Core",
  verify: "To verify",
  "popular-memory": "Popular memory",
};
