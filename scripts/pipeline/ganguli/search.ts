/**
 * Keyword retrieval over Ganguli sections. Pure, so it can be tested on
 * fixtures. Ranking is BM25 over the query terms (a term may be a phrase),
 * which is enough to put a reviewer in front of the right few sections.
 */
import type { Parva } from "../../../src/lib/schema";
import type { GanguliSection, PassageHit } from "./types";

/**
 * Names as Ganguli spells them, checked against the Gutenberg text. Ambiguous
 * forms are left out on purpose: "Krishna" also names Draupadi, "Partha" and
 * "son of Kunti" name any of the three elder Pandavas, "Suta" is a caste.
 */
export const NAME_ALIASES: Record<string, string[]> = {
  draupadi: ["Draupadi", "Yajnaseni", "Panchali", "daughter of Drupada"],
  karna: ["Karna", "Radheya", "Vasusena", "Vaikartana", "son of Radha", "Suta's son"],
  bhishma: ["Bhishma", "Devavrata", "son of Santanu", "son of Ganga", "Ganga's son"],
  krishna: ["Vasudeva", "Kesava", "Keshava", "Janardana", "Madhava", "Govinda", "Hrishikesa", "Achyuta"],
  yudhishthira: ["Yudhishthira", "Yudhisthira", "Ajatasatru", "Dharmaraja"],
  arjuna: ["Arjuna", "Dhananjaya", "Phalguna", "Jishnu", "Savyasachin"],
  bhima: ["Bhimasena", "Vrikodara"],
  kunti: ["Kunti", "Pritha"],
  gandhari: ["Gandhari"],
  drona: ["Drona", "Bharadwaja's son"],
  duryodhana: ["Duryodhana", "Suyodhana"],
  dhritarashtra: ["Dhritarashtra"],
  vidura: ["Vidura", "Kshatta", "Kshattri"],
  amba: ["Amba", "Amva"],
  shikhandi: ["Sikhandin", "Shikhandi", "Sikhandi", "Sikhandini"],
  ashvatthama: ["Aswatthaman", "Drona's son"],
  shakuni: ["Sakuni", "Subala's son"],
};

/** Aliases for a character id, falling back to the id itself, capitalised. */
export function aliasesFor(id: string): string[] {
  return NAME_ALIASES[id] ?? [id.charAt(0).toUpperCase() + id.slice(1)];
}

export interface Query {
  /** Every group must match at least once. Each group is a list of alternatives. */
  all?: string[][];
  /** Terms that add to the score when present. */
  any?: string[];
  parvas?: Parva[];
}

export interface SearchOptions {
  limit?: number;
  snippetChars?: number;
  maxSnippets?: number;
  /** Weight of the required ("all") terms in the score; "any" terms weigh 1. Default 1. */
  requiredWeight?: number;
  /** At most this many hits per parva, so one long book cannot crowd out the rest. */
  perParva?: number;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whole-word, case-insensitive matcher for a word or phrase. Apostrophes match either style. */
export function termRegex(term: string): RegExp {
  const body = escape(term.trim())
    .replace(/'/g, "['\u2019]")
    .replace(/\s+/g, "\\s+");
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, "giu");
}

function count(re: RegExp, text: string): number {
  re.lastIndex = 0;
  let n = 0;
  while (re.exec(text)) n++;
  return n;
}

export function searchSections(
  sections: GanguliSection[],
  query: Query,
  opts: SearchOptions = {},
): PassageHit[] {
  const { limit = 10, snippetChars = 240, maxSnippets = 3, requiredWeight = 1, perParva = Infinity } = opts;
  const pool = query.parvas?.length ? sections.filter((s) => query.parvas!.includes(s.parva)) : sections;
  if (!pool.length) return [];

  const groups = (query.all ?? []).map((g) => g.map(termRegex));
  const scored = (query.any ?? []).map(termRegex);
  const required = new Set(groups.flat());
  const allTerms = [...groups.flat(), ...scored];
  if (!allTerms.length) return [];

  const avgLen = pool.reduce((a, s) => a + s.text.length, 0) / pool.length;
  const df = new Map<RegExp, number>();
  const tf = pool.map((s) => {
    const m = new Map<RegExp, number>();
    for (const re of allTerms) {
      const c = count(re, s.text);
      if (c) {
        m.set(re, c);
        df.set(re, (df.get(re) ?? 0) + 1);
      }
    }
    return m;
  });

  const k1 = 1.2;
  const b = 0.75;
  const hits: PassageHit[] = [];
  pool.forEach((s, i) => {
    const t = tf[i];
    if (!groups.every((g) => g.some((re) => t.has(re)))) return;
    let score = 0;
    for (const [re, c] of t) {
      const n = df.get(re) ?? 0;
      const idf = Math.log(1 + (pool.length - n + 0.5) / (n + 0.5));
      const w = required.has(re) ? requiredWeight : 1;
      score += (w * idf * c * (k1 + 1)) / (c + k1 * (1 - b + (b * s.text.length) / avgLen));
    }
    if (score > 0) hits.push({ section: s, score, snippets: [] });
  });

  hits.sort((x, y) => y.score - x.score || x.section.ordinal - y.section.ordinal);
  const perParvaCount = new Map<string, number>();
  const top: PassageHit[] = [];
  for (const h of hits) {
    if (top.length >= limit) break;
    const n = perParvaCount.get(h.section.parva) ?? 0;
    if (n >= perParva) continue;
    perParvaCount.set(h.section.parva, n + 1);
    top.push(h);
  }
  for (const h of top) h.snippets = snippets(h.section.text, allTerms, snippetChars, maxSnippets);
  return top;
}

/** Verbatim windows of text around the first matches, without overlaps. */
export function snippets(text: string, terms: RegExp[], width: number, max: number): string[] {
  const spans: [number, number][] = [];
  for (const re of terms) {
    re.lastIndex = 0;
    const m = re.exec(text);
    if (m) spans.push([m.index, m.index + m[0].length]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  const out: string[] = [];
  let lastEnd = -1;
  for (const [a] of spans) {
    if (out.length >= max) break;
    if (a < lastEnd) continue;
    const start = Math.max(0, a - Math.floor(width / 2));
    const end = Math.min(text.length, start + width);
    out.push(text.slice(start, end).replace(/\s+/g, " ").trim());
    lastEnd = end;
  }
  return out;
}

/**
 * Normalise for quote matching: unify quote marks and dashes, collapse
 * whitespace, lower-case. Ganguli's punctuation varies between volumes.
 */
export function normaliseForMatch(s: string): string {
  return s
    .replace(/[\u2018\u2019\u201B`]/g, "'")
    .replace(/[\u201C\u201D\u201F]/g, '"')
    .replace(/\s*(?:[\u2013\u2014]|--|\s-\s)\s*/g, " - ")
    .replace(/\[\d+\]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Is `quote` really in `text`? Used to reject LLM drafts whose evidence is not
 * in the passage. Leading and trailing quote marks and ellipses on the quote
 * are ignored; everything else must match after normalisation.
 */
export function findQuote(text: string, quote: string): boolean {
  const q = normaliseForMatch(quote).replace(/^["'.\s\u2026]+|["'.\s\u2026]+$/g, "");
  if (q.length < 12) return false;
  return normaliseForMatch(text).includes(q);
}
