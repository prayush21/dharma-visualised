import type { LayoutNodeKind } from "@/lib/layout";

/**
 * The minimal, serializable detail the Server Component hands the canvas for each
 * node. Milestone 3 replaces the card that reads it with the richer DetailPanel.
 */
export interface NodeDetail {
  kind: LayoutNodeKind;
  title: string;
  /** Short context line: the speaker, the character, or the layer and the moment retold. */
  meta?: string;
  paragraphs: string[];
  citation?: string;
  statusLabel?: string;
  /** Extra note, such as "Not in Vyasa." for popular tellings. */
  flag?: string;
  /** Accent colour: the character or source layer colour. */
  accent: string;
  /** Accessible name for the node button. */
  ariaLabel: string;
}

export type NodeDetails = Record<string, NodeDetail>;
