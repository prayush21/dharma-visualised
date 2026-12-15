import type { SourceLayer, Status } from "@/lib/schema";

/** Core palette from the brief. Mirrored as CSS variables in globals.css. */
export const palette = {
  ground: "#FBF4E6",
  vyasa: "#23306B",
  centre: "#B23A1E",
  ring: "#D98324",
  ink: "#2A2420",
} as const;

/**
 * One distinct hue per source layer. Each is also used as small text, so each meets
 * WCAG AA (4.5:1) on the cream ground and on the #FFF9EE chip fill. Ratios on cream:
 * vyasa-critical 11.2, vulgate 4.7, classical 6.5, regional 4.6, modern-literary 5.1,
 * popular 4.9. tests/theme.test.ts keeps it that way.
 */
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
