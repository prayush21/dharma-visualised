/**
 * Turn search hits into labelled passages for a prompt. Long sections are cut
 * down to the paragraphs around the character's names, so a prompt carries
 * the scenes that matter rather than whole cantos. Pure.
 */
import type { GanguliSection, PassageHit } from "../ganguli/types";
import { termRegex } from "../ganguli/search";
import { PARVA_BOOK } from "../ganguli/sources";

export interface Passage {
  /** Label used in prompts and evidence, e.g. "P3". */
  ref: string;
  section: GanguliSection;
  /** Verbatim excerpt of section.text (paragraphs joined, "[...]" between gaps). */
  excerpt: string;
}

export interface PassageOptions {
  /** Max characters of excerpt per section. */
  perSection?: number;
  /** Max characters across all passages. */
  total?: number;
  /** Paragraphs of context kept on each side of a matching paragraph. */
  context?: number;
}

/** Order passages as the story runs: by book, then section. */
export function storyKey(s: GanguliSection): number {
  return PARVA_BOOK[s.parva] * 1000 + s.ordinal;
}

export function buildPassages(hits: PassageHit[], names: string[], opts: PassageOptions = {}): Passage[] {
  const { perSection = 6000, total = 120_000, context = 1 } = opts;
  const res = names.map(termRegex);
  const chosen: { section: GanguliSection; excerpt: string }[] = [];
  let used = 0;
  for (const h of hits) {
    if (used >= total) break;
    const excerpt = excerptFor(h.section.text, res, Math.min(perSection, total - used), context);
    if (!excerpt) continue;
    chosen.push({ section: h.section, excerpt });
    used += excerpt.length;
  }
  return chosen
    .sort((a, b) => storyKey(a.section) - storyKey(b.section))
    .map((c, i) => ({ ref: `P${i + 1}`, ...c }));
}

/** Paragraphs that mention a name, with neighbours, capped at `max` characters. */
export function excerptFor(text: string, names: RegExp[], max: number, context: number): string {
  const paras = text.split(/\n{2,}/);
  if (text.length <= max) return text;
  const keep = new Set<number>();
  paras.forEach((p, i) => {
    if (names.some((re) => ((re.lastIndex = 0), re.test(p)))) {
      for (let j = Math.max(0, i - context); j <= Math.min(paras.length - 1, i + context); j++) keep.add(j);
    }
  });
  if (!keep.size) for (let j = 0; j < Math.min(paras.length, 3); j++) keep.add(j);
  const out: string[] = [];
  let len = 0;
  let prev = -1;
  for (const i of [...keep].sort((a, b) => a - b)) {
    const p = paras[i];
    if (len + p.length > max) break;
    if (prev !== -1 && i !== prev + 1) out.push("[...]");
    out.push(p);
    len += p.length;
    prev = i;
  }
  return out.join("\n\n");
}

/** How a passage is labelled for the model and for reviewers. */
export function passageHeader(p: Passage): string {
  const s = p.section;
  return `[${p.ref}] Ganguli, ${s.parva} Parva${s.subParva ? `, ${s.subParva}` : ""}, section ${s.section}`;
}
